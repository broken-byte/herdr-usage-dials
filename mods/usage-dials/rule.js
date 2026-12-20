// Pure logic for the usage-dials mod: reading Claude Code's reply, deciding
// what a dial says and how it is colored, wording times. It imports nothing
// from Herdr, so Node runs it: node --test test/

export const WARN_USED = 70; // amber from this much used
export const CRIT_USED = 90; // red from this much used
export const STALE_MS = 15 * 60 * 1000; // a reading older than this is dimmed

const clamp = (n) => Math.max(0, Math.min(100, n));
const toMs = (iso) => {
  const ms = typeof iso === "string" ? Date.parse(iso) : NaN;
  return Number.isFinite(ms) ? ms : null;
};

// Claude's apps show "used" rounded up (27.1 is 28). The row shows that same
// whole number, so it agrees with the desktop app.
function usedPercent(whole, precise) {
  if (Number.isFinite(whole)) return clamp(Math.ceil(whole));
  if (Number.isFinite(precise)) return clamp(Math.ceil(precise));
  return null;
}

function makeWindow(key, label, name, used, resetsAt) {
  return { key, label, name, used, left: 100 - used, resetsAt };
}

function scopeName(l) {
  const surface = l.scope?.surface;
  const name = l.scope?.model?.display_name
    || (typeof surface === "string" ? surface : surface?.display_name)
    || l.scope_key;
  return name ? String(name).replace(/^./, (c) => c.toUpperCase()) : null;
}

function fromLimit(l) {
  const used = usedPercent(l?.percent, l?.percent_precise);
  if (used === null) return null;
  const resetsAt = toMs(l.resets_at);
  if (l.kind === "session") return makeWindow("session", "5h", "5-hour window", used, resetsAt);
  if (l.kind === "weekly_all") return makeWindow("week", "Week", "Week, all models", used, resetsAt);
  if (l.kind === "weekly_scoped") {
    const name = scopeName(l);
    if (name) return makeWindow(`week:${name.toLowerCase()}`, name, `Week, ${name}`, used, resetsAt);
  }
  return null;
}

// Claude Code before `limits[]`: the two plain windows, no per-model one.
function fromLegacy(rl) {
  const out = [];
  const add = (w, key, label, name) => {
    const used = usedPercent(w?.utilization, w?.utilization_precise);
    if (used !== null) out.push(makeWindow(key, label, name, used, toMs(w.resets_at)));
  };
  add(rl.five_hour, "session", "5h", "5-hour window");
  add(rl.seven_day, "week", "Week", "Week, all models");
  return out;
}

const ORDER = { session: 0, week: 1 };
const rank = (w) => ORDER[w.key] ?? 2;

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
  const windows = (Array.isArray(rl.limits) ? rl.limits.map(fromLimit).filter(Boolean) : fromLegacy(rl))
    .sort((a, b) => rank(a) - rank(b));
  if (windows.length === 0) return { ok: false, error: "Claude Code answered without any limits" };
  const readAt = toMs(rl.seven_day_breakdown?.as_of);
  return { ok: true, at: Math.min(now, readAt ?? now), windows };
}

// A saved reading, checked: null unless it has the shape parse() gives.
export function restore(text) {
  try {
    const r = JSON.parse(text);
    const good = Number.isFinite(r?.at) && Array.isArray(r.windows) && r.windows.length > 0
      && r.windows.every((w) => typeof w?.key === "string" && typeof w.label === "string"
        && typeof w.name === "string" && Number.isFinite(w.left) && Number.isFinite(w.used));
    return good ? { at: r.at, windows: r.windows } : null;
  } catch {
    return null;
  }
}

// Made-up numbers that show all three colors: for a preview, or a look at the
// art. A block with props { "demo": true } shows these and asks nothing.
export function demo(now) {
  const hour = 60 * 60 * 1000;
  return {
    at: now,
    windows: [
      makeWindow("session", "5h", "5-hour window", 34, now + 3 * hour),
      makeWindow("week", "Week", "Week, all models", 76, now + 52 * hour),
      makeWindow("week:fable", "Fable", "Week, Fable", 93, now + 52 * hour),
    ],
  };
}

export const level = (used) => (used >= CRIT_USED ? "crit" : used >= WARN_USED ? "warn" : "ok");

// A number that can no longer be trusted: its window has reset since the
// reading, or the reading itself is old.
export const outdated = (w, at, now) => now - at > STALE_MS || (w.resetsAt !== null && w.resetsAt <= now);

export const tightest = (windows) => windows.reduce((a, b) => (b.used > a.used ? b : a));

// When to read again: `every` from now, or just after the next reset.
export function nextReadAt(windows, now, every) {
  const resets = windows.map((w) => w.resetsAt).filter((r) => r !== null && r > now).map((r) => r + 30 * 1000);
  return Math.min(now + every, ...resets);
}

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

// "2:30 PM" today, "Tue 11:00 AM" any other day, in this computer's time zone.
export function clock(ms, now) {
  const d = new Date(ms);
  const n = new Date(now);
  const h = d.getHours();
  const time = `${h % 12 || 12}:${String(d.getMinutes()).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
  const today = d.getFullYear() === n.getFullYear() && d.getMonth() === n.getMonth() && d.getDate() === n.getDate();
  return today ? time : `${DAYS[d.getDay()]} ${time}`;
}

// A dial's hover text. Times are clock times, so it stays right while shown.
export function tip(w, at, now, problem = null) {
  const parts = [`${w.name}: ${w.used}% used, ${w.left}% left`];
  if (w.resetsAt !== null) parts.push(w.resetsAt <= now ? "it has reset since" : `resets ${clock(w.resetsAt, now)}`);
  parts.push(`read ${clock(at, now)}`);
  if (problem) parts.push(`last try failed: ${problem}`);
  return parts.join(" · ");
}
