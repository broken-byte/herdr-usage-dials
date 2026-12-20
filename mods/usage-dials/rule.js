// Pure logic for the usage-dials mod: reading Claude Code's reply, deciding
// what a dial says and how it is colored, wording times. It imports nothing
// from Herdr, so Node runs it: node --test test/

export const WARN_USED = 70; // amber from this much used
export const CRIT_USED = 90; // red from this much used
export const STALE_MS = 15 * 60 * 1000; // a number older than this is dimmed

const clamp = (n) => Math.max(0, Math.min(100, n));
const toMs = (iso) => {
  const ms = typeof iso === "string" ? Date.parse(iso) : NaN;
  return Number.isFinite(ms) ? ms : null;
};
const capital = (s) => String(s).replace(/^./, (c) => c.toUpperCase());

// Claude Code's reply rounds "used" up (27.1 is 28). The dial shows that same
// whole number.
function usedPercent(whole, precise) {
  if (Number.isFinite(whole)) return clamp(Math.ceil(whole));
  if (Number.isFinite(precise)) return clamp(Math.ceil(precise));
  return null;
}

// One limit, as a dial shows it. `at` is when its number was read.
function makeWindow(key, label, name, used, resetsAt, at = null) {
  return { key, label, name, used, left: 100 - used, resetsAt, at };
}

const modelWindow = (name, used, resetsAt) =>
  makeWindow(`week:${name.toLowerCase()}`, name, `Week, ${name}`, used, resetsAt);

function scopeName(l) {
  const surface = l.scope?.surface;
  const name = l.scope?.model?.display_name
    || (typeof surface === "string" ? surface : surface?.display_name)
    || l.scope_key;
  return name ? capital(name) : null;
}

function fromLimit(l) {
  const used = usedPercent(l?.percent, l?.percent_precise);
  if (used === null) return null;
  const resetsAt = toMs(l.resets_at);
  if (l.kind === "session") return makeWindow("session", "5h", "5-hour window", used, resetsAt);
  if (l.kind === "weekly_all") return makeWindow("week", "Week", "Week, all models", used, resetsAt);
  if (l.kind === "weekly_scoped") {
    const name = scopeName(l);
    if (name) return modelWindow(name, used, resetsAt);
  }
  return null;
}

// The reply's older fields, which it still carries beside `limits[]`: the two
// plain windows, and per-model weeks in `model_scoped`.
function fromLegacy(rl) {
  const out = [];
  const add = (w, key, label, name) => {
    const used = usedPercent(w?.utilization, w?.utilization_precise);
    if (used !== null) out.push(makeWindow(key, label, name, used, toMs(w.resets_at)));
  };
  add(rl.five_hour, "session", "5h", "5-hour window");
  add(rl.seven_day, "week", "Week", "Week, all models");
  for (const m of Array.isArray(rl.model_scoped) ? rl.model_scoped : []) {
    const used = usedPercent(m?.utilization, m?.utilization_precise);
    if (m?.display_name && used !== null) out.push(modelWindow(capital(m.display_name), used, toMs(m.resets_at)));
  }
  return out;
}

const ORDER = { session: 0, week: 1 };
const rank = (w) => ORDER[w.key] ?? 2;
const inRowOrder = (windows) => [...windows].sort((a, b) => rank(a) - rank(b));

// The helper's output -> { ok: true, at, windows } or { ok: false, error }.
// `at` is when Claude Code read the numbers: it can answer from a copy it kept.
export function parse(text, now) {
  let reply = null;
  for (const line of String(text ?? "").split("\n")) {
    if (!line.includes('"control_response"')) continue;
    try { reply = JSON.parse(line); } catch { reply = null; }
    if (reply?.type === "control_response") break;
    reply = null;
  }
  if (!reply) return { ok: false, error: "Claude Code didn't answer" };
  const res = reply.response ?? {};
  if (res.subtype !== "success") return { ok: false, error: String(res.error ?? "Claude Code couldn't read the limits") };
  const rl = res.response?.rate_limits ?? {};
  const found = (Array.isArray(rl.limits) ? rl.limits : []).map(fromLimit).filter(Boolean);
  // The older fields fill in for any limit `limits[]` leaves out.
  const have = new Set(found.map((w) => w.key));
  for (const w of fromLegacy(rl)) if (!have.has(w.key)) found.push(w);
  if (found.length === 0) return { ok: false, error: "Claude Code answered without any limits" };
  const at = Math.min(now, toMs(rl.seven_day_breakdown?.as_of) ?? now);
  return { ok: true, at, windows: inRowOrder(found).map((w) => ({ ...w, at })) };
}

// A reply can leave a limit out for one reading, and its dial would blink away.
// Keep the dial it had, with its own older time, for as long as that number
// could still be shown: not stale, its window not reset.
export function carryOver(previous, windows, now) {
  const have = new Set(windows.map((w) => w.key));
  const kept = (previous ?? []).filter((w) => !have.has(w.key) && !outdated(w, now));
  return inRowOrder([...windows, ...kept]);
}

// A saved reading, checked: null unless it has the shape parse() gives.
export function restore(text) {
  try {
    const r = JSON.parse(text);
    const good = Number.isFinite(r?.at) && Array.isArray(r.windows) && r.windows.length > 0
      && r.windows.every((w) => typeof w?.key === "string" && typeof w.label === "string"
        && typeof w.name === "string" && Number.isFinite(w.left) && Number.isFinite(w.used));
    if (!good) return null;
    // A reading saved by 0.1.0 has one time for all its numbers.
    return { at: r.at, windows: r.windows.map((w) => ({ ...w, resetsAt: w.resetsAt ?? null, at: Number.isFinite(w.at) ? w.at : r.at })) };
  } catch {
    return null;
  }
}

// Made-up numbers that show all three colors: for a preview, or a look at the
// art. A block with props { "demo": true } shows these and asks nothing.
export function demo(now) {
  const soon = new Date(now + 3 * 60 * 60 * 1000);
  soon.setMinutes(30, 0, 0);
  const later = new Date(now + 2 * 24 * 60 * 60 * 1000);
  later.setHours(11, 0, 0, 0);
  const windows = [
    makeWindow("session", "5h", "5-hour window", 34, soon.getTime()),
    makeWindow("week", "Week", "Week, all models", 76, later.getTime()),
    modelWindow("Fable", 93, later.getTime()),
  ];
  return { at: now, windows: windows.map((w) => ({ ...w, at: now })) };
}

export const level = (used) => (used >= CRIT_USED ? "crit" : used >= WARN_USED ? "warn" : "ok");

// A number that can no longer be trusted: it was read long ago, or its window
// has reset since.
export const outdated = (w, now) => now - w.at > STALE_MS || (w.resetsAt !== null && w.resetsAt <= now);

export const tightest = (windows) => windows.reduce((a, b) => (b.used > a.used ? b : a));

// When to read again: `every` from now, or just after the next reset.
export function nextReadAt(windows, now, every) {
  const resets = windows.map((w) => w.resetsAt).filter((r) => r !== null && r > now).map((r) => r + 30 * 1000);
  return Math.min(now + every, ...resets);
}

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

// "2:30 PM" today, "Tue 11:00 AM" any other day, in this computer's time zone.
// Short, for under a dial, drops the minutes of a full hour: "Tue 11 AM".
export function clock(ms, now, short = false) {
  const d = new Date(ms);
  const n = new Date(now);
  const h = d.getHours();
  const minutes = short && d.getMinutes() === 0 ? "" : `:${String(d.getMinutes()).padStart(2, "0")}`;
  const time = `${h % 12 || 12}${minutes} ${h < 12 ? "AM" : "PM"}`;
  const today = d.getFullYear() === n.getFullYear() && d.getMonth() === n.getMonth() && d.getDate() === n.getDate();
  return today ? time : `${DAYS[d.getDay()]} ${time}`;
}

// The line under a dial's name: when its limit resets. Empty when not known.
export function resetLine(w, now) {
  if (w.resetsAt === null) return "";
  return w.resetsAt <= now ? "has reset" : clock(w.resetsAt, now, true);
}

// A dial's hover label: the whole picture of its number, and when it was read.
// The reset time is on the row itself.
export function tip(w, now, problem = null) {
  const parts = [`${w.name}: ${w.used}% used, ${w.left}% left`, `read ${clock(w.at, now)}`];
  if (w.resetsAt !== null && w.resetsAt <= now) parts.push("it has reset since");
  if (problem) parts.push(`last try failed: ${problem}`);
  return parts.join(" · ");
}
