# Usage dials

A row of dashboard dials in the Herdr sidebar showing how much of the person's Claude plan is used: the 5-hour window, the week for all models, and the week for each model with its own limit. They look once and know whether to slow down, without opening another app.

![Usage dials](preview.png)

## What you see

One block, 98 px tall, as wide as the sidebar, with a 1 px line in the theme's `border` color along its top. Inside, the dials sit in a row, spread evenly (`justify_around`), centered vertically.

Each dial is a cell 72 px wide and 82 px tall:

- **The ring:** 64 × 64 px, centered in the cell's width, at its top. A 270-degree arc, open at the bottom, with round ends. The track is the theme's `dim` at 30% opacity. Over it, the used part fills clockwise from the bottom-left end.
- **The number:** the percent used with its sign (`34%`), 16 px semibold, centered in the ring.
- **The label:** 11.5 px in `muted`, centered, 54 px from the top of the cell, so it sits in the ring's open bottom. `5h` for the 5-hour window, `Week` for all models, and the model's name (`Fable`) for a per-model week.
- **The reset time:** 10.5 px in `muted`, centered, 68 px from the top of the cell, under the label. `2:30 PM` when the limit resets today, `Tue 11 AM` on another day; the minutes of a full hour are left out here. `has reset` once that time has passed. Nothing when the reply gives no reset time.

Order, left to right: 5-hour, week, then per-model weeks.

Colors, by percent used:

| Used | Ring | Number |
|---|---|---|
| under 70 | `ansi2` (green) | `foreground` |
| 70 to 89 | `ansi3` (yellow) | `ansi3` |
| 90 and up | `ansi1` (red) | `ansi1` |
| not to be trusted (see below) | `dim` | `dim` |

Before the first reading, the block shows `Usage…` in 12 px `dim`, centered. If the first reading fails, `Usage unavailable`. Under 160 px wide those are `…` and `!`.

## How it behaves

- **Reading.** Once when it starts, then every 5 minutes, and 30 seconds after any limit's reset time if that comes sooner. A clock tick every 60 seconds decides.
- **Hidden window.** While `window().visible` is false it asks nothing, as long as it has a reading. When the window is back and a reading is due, it asks at once, from `render`.
- **Failure.** It keeps the last reading on show, tries once more after 60 seconds, then goes back to every 5 minutes. The reason is added to each dial's hover label.
- **Click** anywhere on the row, or the command `usage-dials.refresh` (in the palette as "Read Claude usage again"): every dial goes grey, it asks now, and the colors return with the answer.
- **Hover.** Each dial has a faint `hover` background and a hover label (`tooltip`): `Week, all models: 64% used, 36% left · read 10:42 AM`. The time is when that dial's number was read, a clock time in the computer's zone, 12-hour, with the weekday when not today. A limit whose reset time has passed adds ` · it has reset since`. The reset time itself is on the row, not in the label.
- **A limit missing from a reply.** A limit that `limits[]` leaves out is read from the reply's older fields (see The reply). A limit missing from the whole reply keeps the dial it had, with its own older read time, until that number is not to be trusted; then the dial goes.
- **Not to be trusted.** A dial is grey when its reading is more than 15 minutes old, or its reset time has passed since the reading.
- **Narrow.** When the dials don't all fit (each needs 72 px plus 8 px of room), only the one with the most used shows, and its hover label lists all of them: `5h 34% used · Week 76% used · Fable 93% used`.
- **Restart.** The last reading is saved in `localStorage` and shown at once on the next start, grey if it is old.
- **Demo.** With props `{ "demo": true }` it shows 34, 76 and 93 and never asks.

## Built from

- **Layout:** one `block`, `"size": { "px": 98 }`, `"content": { "mod": "usage-dials" }`, in the sidebar column between the lists and the footer. A shipped layout is cloned first (`layout.clone`).
- **`mods/usage-dials/mod.json`:** `"place": "none"`, and one palette entry for `usage-dials.refresh`.
- **`main.js`:** the view. From `herdr`: `exec`, `appHome`, `checking`, `nextCommand`, `props`, `settings` (zoom, to turn the reported width into px), `theme`, `window`. From `gpui-kit`: `View`, `div`, `svg`. From `gpui-base`: `h_flex`. `init` returns before any timer or `exec` when `checking()` is true.
- **`rule.js`:** everything that isn't drawing, with no Herdr imports, so Node tests it: reading the reply, keeping a dial a reply left out, the color level, what counts as old, when to read next, clock wording, the reset line, hover text, the demo numbers. Each window carries the time its own number was read.
- **`usage.sh <working folder>`:** runs `claude -p --safe-mode --no-session-persistence --input-format stream-json --output-format stream-json --verbose` with its input from a file holding one line, `{"type":"control_request","request_id":"herdr-usage-dials","request":{"subtype":"get_usage","skip_behaviors":true}}`. It waits up to 25 seconds for a line containing `"control_response"`, gives the CLI 3 seconds to leave by itself, ends it, and prints that line. Exit 0 with the reply, 127 when `claude` isn't on the PATH or in `/opt/homebrew/bin`, `~/.local/bin` or `/usr/local/bin`, 1 otherwise. The view calls it with `exec("sh", [script, "<app home>/cache/usage-dials"], { timeout: 40000 })`.
- **The reply:** `response.response.rate_limits.limits[]`, each `{ kind, percent, percent_precise, resets_at, scope, scope_key }`. `kind` is `session`, `weekly_all` or `weekly_scoped`; a scoped one is named by `scope.model.display_name`, else `scope.surface`, else `scope_key`. The number shown is `percent`, which Claude Code has already rounded up (`percent_precise` rounded up when `percent` is missing), kept within 0 to 100. `rate_limits.seven_day_breakdown.as_of` is when Claude Code read the numbers, and is the reading's time when present and not in the future. The older fields, which 2.1.353 still sends beside `limits[]`: `five_hour` and `seven_day` (`utilization`, `resets_at`), and `model_scoped[]`, one `{ display_name, utilization, resets_at }` per model with its own week. They are used for any limit `limits[]` doesn't give.
- **Art:** `mods/usage-dials/gauge/track.svg` and `arc-1.svg` to `arc-100.svg`, drawn by `tools/make-gauges.mjs`. Each is a 100 × 100 box with one stroked path: radius 42, stroke 10, round caps, starting at 135 degrees (bottom left) and sweeping 270 degrees × percent clockwise. Shown with `svg(path).size(64)` and tinted with `text_color`.

## Watch out

- A mod can't draw a shape. Don't look for a canvas or an arc: it is one SVG per percent, layered with `absolute()` over the track inside a `relative()` cell.
- `init`'s first argument is not the block's props. Read them with `props()`.
- `window().visible` is false while the window is covered or on another desktop, and `herdr-app shot` still works then. A mod that waited for a visible window before its first reading looked dead in a screenshot; that is why the first reading ignores it.
- Claude Code can answer `get_usage` with success and no limits. Treat it as a failure and keep the old reading.
- The CLI leaves by itself about 2 seconds after answering. Let it, so it removes its own record from `~/.claude/sessions/`; kill it only after that wait.
- Give the helper one fixed working folder. Claude Code names its session after the folder, and a new temporary folder per reading is needless noise.
- `get_usage` is internal to Claude Code (seen working on 2.1.353) and can change without notice.
- `on_size_change` reports window px: divide by `settings().zoom` before comparing with px you wrote.
- A hover label needs a hover style. On Herdr 0.1.21, `tooltip` on a `div` with an id and no `hover` style showed nothing; with `.hover(...)` on the same element, as Herdr's own buttons have it, the label appears. You can't hover from a script, so a person has to confirm it.
- A reply can leave one limit out, and its dial then blinks away for a reading. Read the older fields too, and keep the last number of a missing limit for a while.
- Tested on macOS only.

## Done when

- `node --test test/` passes: 22 tests.
- `herdr-app check ~/.config/herdr-app/mods/usage-dials` passes.
- With `"props": { "demo": true }` the block shows 34% in green, 76% in yellow and 93% in red, each arc ending where its percent says: 76% stops just past 2 o'clock. Under each name is a reset time: a time on the half hour under `5h`, a weekday and `11 AM` under the other two.
- Hovering a dial shows `<name>: N% used, M% left · read <time>`.
- Without it, real numbers appear within about 10 seconds of the block first showing.
- `herdr-app do usage-dials.refresh` turns every dial grey, then colored again within about 10 seconds.
- After a reading, `~/.config/herdr-app/cache/usage-dials/` is empty and no `claude -p --safe-mode` process is left running.
