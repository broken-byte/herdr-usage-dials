// Usage dials: how much of your Claude plan is used, as a row of dashboard
// dials: the 5-hour window, the week for all models, and the week for each
// model that has its own limit (Fable). The numbers are what is USED. Under
// each dial: its name and when it resets. Hover one for used, left and when
// it was read; click the row, or run "Read Claude usage again" from the
// palette, to read again now.
// usage.sh says where the numbers come from; tools/make-gauges.mjs in the
// repo draws the rings.
import { View, div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { appHome, checking, exec, nextCommand, props, settings, theme, window } from "herdr";
import { carryOver, demo, level, nextReadAt, outdated, parse, resetLine, restore, tightest, tip } from "./rule.js";

const MOD = "usage-dials"; // this folder's name; change it here if you rename the folder
const TICK_MS = 60 * 1000; // how often it looks at the clock
const EVERY_MS = 5 * 60 * 1000; // how often it asks Claude Code
const RETRY_MS = 60 * 1000; // one quick second try after a failure
const HELPER_TIMEOUT_MS = 40 * 1000;
const SAVED = "reading";

const ART = `mods/${MOD}/gauge`;
const RING = 64; // the dial, px
const CELL_W = RING + 8; // room for the reset time, which can be wider than the dial
const CELL_H = RING + 18; // the dial, its name in the dial's open bottom, the reset time under that
const CELL_GAP = 8; // the least room between two dials

export default class UsageDials extends View {
  init(_props, cx) {
    // props { "demo": true }: made-up numbers in all three colors, nothing asked.
    this.demo = Boolean(props()?.demo);
    this.reading = this.demo ? demo(Date.now()) : restore(localStorage.getItem(SAVED)); // { at, windows } or null
    this.problem = null; // why the last try failed
    this.failures = 0;
    this.nextAt = this.demo ? Infinity : 0;
    this.fetching = false;
    this.asked = false; // a click is waiting for its answer
    this.width = null;
    this.dimmed = false;
    if (checking() || this.demo) return;
    cx.timer.every(TICK_MS, (cx) => this.tick(cx));
    cx.spawn(async (cx) => {
      for (;;) if (String(await nextCommand()) === "refresh") this.ask(cx);
    });
    this.tick(cx);
  }

  tick(cx) {
    const now = Date.now();
    // Dials dim when they get old; nothing else on the row changes by itself.
    const dimmed = Boolean(this.reading?.windows.some((w) => outdated(w, now)));
    if (dimmed !== this.dimmed) {
      this.dimmed = dimmed;
      cx.notify();
    }
    // Nobody is looking: keep the reading it has. render() picks it up again.
    if (window()?.visible === false && this.reading) return;
    if (now >= this.nextAt) this.fetch(cx);
  }

  // A person asked: grey the dials until the answer is in.
  ask(cx) {
    if (this.demo) return;
    this.asked = true;
    cx.notify();
    this.fetch(cx);
  }

  fetch(cx) {
    if (this.fetching) return;
    this.fetching = true;
    cx.spawn(async (cx) => {
      let result;
      try {
        const home = appHome();
        const r = await exec("sh", [`${home}/mods/${MOD}/usage.sh`, `${home}/cache/${MOD}`], { timeout: HELPER_TIMEOUT_MS });
        result = r.code === 127
          ? { ok: false, error: "the claude program wasn't found" }
          : parse(r.stdout, Date.now());
      } catch (e) {
        result = { ok: false, error: String(e?.message ?? e) };
      }
      const now = Date.now();
      this.fetching = this.asked = false;
      if (result.ok) {
        // A limit the reply left out keeps the dial it had, for a while.
        const windows = carryOver(this.reading?.windows, result.windows, now);
        this.reading = { at: result.at, windows };
        this.problem = null;
        this.failures = 0;
        this.nextAt = nextReadAt(windows, now, EVERY_MS);
        localStorage.setItem(SAVED, JSON.stringify(this.reading));
      } else {
        this.problem = result.error;
        this.failures += 1;
        this.nextAt = now + (this.failures === 1 ? RETRY_MS : EVERY_MS);
      }
      this.dimmed = Boolean(this.reading?.windows.some((w) => outdated(w, now)));
      cx.notify();
    });
  }

  // Green, amber, red, like a dial's zones; grey when the number can't be trusted.
  colors(t, w, now) {
    if (this.asked || outdated(w, now)) return { ring: t.dim, number: t.dim };
    const lv = level(w.used);
    if (lv === "crit") return { ring: t.ansi1, number: t.ansi1 };
    if (lv === "warn") return { ring: t.ansi3, number: t.ansi3 };
    return { ring: t.ansi2, number: t.foreground };
  }

  dial(t, w, now, hover) {
    const c = this.colors(t, w, now);
    const reset = resetLine(w, now);
    const onRing = (el) => el.absolute().top(0).left((CELL_W - RING) / 2);
    const line = (top) => h_flex().absolute().top(top).left(0).w(CELL_W).justify_center();
    // The hover label is attached the way Herdr's own buttons attach theirs: on an element with a hover look.
    return div().id(`dial-${w.key}`).relative().flex_none().w(CELL_W).h(CELL_H).rounded(10)
      .hover((s) => s.bg(t.hover)).tooltip(hover)
      .child(onRing(svg(`${ART}/track.svg`)).size(RING).text_color(t.dim).opacity(0.3))
      .when(w.used > 0, (el) => el.child(onRing(svg(`${ART}/arc-${Math.min(100, w.used)}.svg`)).size(RING).text_color(c.ring)))
      .child(onRing(h_flex()).w(RING).h(RING).items_center().justify_center()
        .text_size(16).font_semibold().text_color(c.number).child(`${w.used}%`))
      .child(line(RING - 10).text_size(11.5).text_color(t.muted).child(w.label))
      .when(Boolean(reset), (el) => el.child(line(RING + 4).text_size(10.5).text_color(t.muted).child(reset)));
  }

  render(cx) {
    const t = theme();
    const now = Date.now();
    // Back in view after a pause: read now, not at the next tick.
    if (window()?.visible && now >= this.nextAt) this.fetch(cx);
    const width = this.width === null ? Infinity : this.width / (settings()?.zoom || 1);
    const row = h_flex().id("usage-dials").size_full().items_center().justify_around().cursor_pointer()
      .border_t(1).border_color(t.border)
      .on_size_change((size, cx) => {
        if (size.width === this.width) return;
        this.width = size.width;
        cx.notify();
      })
      .on_click((_e, cx) => this.ask(cx));

    const windows = this.reading?.windows ?? [];
    if (windows.length === 0) {
      const waiting = !this.problem;
      const wide = width >= 160;
      return row.text_size(12).text_color(t.dim)
        .tooltip(waiting ? "Asking Claude Code for your usage" : `Usage: ${this.problem}. Click to try again.`)
        .child(wide ? (waiting ? "Usage…" : "Usage unavailable") : (waiting ? "…" : "!"));
    }

    // All of them when they fit; on a narrow sidebar, the fullest one alone.
    if (windows.length * (CELL_W + CELL_GAP) + CELL_GAP <= width) {
      return row.children(windows.map((w) => this.dial(t, w, now, tip(w, now, this.problem))));
    }
    const all = windows.map((w) => `${w.label} ${w.used}% used`).join(" · ");
    return row.child(this.dial(t, tightest(windows), now, all));
  }
}
