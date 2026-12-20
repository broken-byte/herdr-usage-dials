# Usage dials for Herdr

How much of your Claude plan you have used, as dashboard dials in your [Herdr](https://herdr.dev) sidebar: the 5-hour window, the week for all models, and the week for any model with a limit of its own, such as Fable. No more opening another app to check three numbers.

![Usage dials for Herdr: three ring gauges reading 34%, 76% and 93%, in green, amber and red](preview.png)

*Sample numbers, to show the three colors.*

## What you get

- **Your usage, always in view.** One dial per limit your plan reports, with the percent used inside it and its name underneath.
- **Color by how close you are.** A dial is green, turns amber from 70% used and red from 90%.
- **It updates by itself.** A new reading every 5 minutes while the Herdr window is in view, and right away when you come back to it. You never have to ask.
- **Click to read now.** Click the row, or run **Read Claude usage again** from the command palette, when you don't want to wait. The dials go grey until the answer is in.
- **No stale numbers passed off as fresh.** A dial goes grey when its reading is more than 15 minutes old or its window has reset since. The last reading is kept across restarts, so the row is never empty while it asks.
- **Fits a folded sidebar.** When there is no room for every dial, the fullest one shows alone.

## Where the numbers come from

From your own `claude` program, the Claude Code CLI. Nothing else is asked, and the mod never sees a password, a token or your Keychain.

Every reading runs this, through `mods/usage-dials/usage.sh`:

```sh
claude -p --safe-mode --no-session-persistence \
  --input-format stream-json --output-format stream-json --verbose
```

and gives it a single line of input:

```json
{"type":"control_request","request_id":"herdr-usage-dials","request":{"subtype":"get_usage","skip_behaviors":true}}
```

Claude Code answers with the limits it reads for its own usage screen (`rate_limits.limits[]`: `session`, `weekly_all`, and a `weekly_scoped` entry per model), and the script ends it. What that means for you:

- **It uses none of your plan.** There is no prompt in that input, so no turn starts and no model runs.
- **It is your sign-in, used by Claude Code.** Claude Code asks Anthropic the way it does for `/usage`. The mod reads only the reply.
- **Your setup stays out of it.** `--safe-mode` keeps hooks, MCP servers and plugins out of that run, and `--no-session-persistence` saves no conversation.
- **It is a short-lived process.** Each reading is a Claude Code process that lives about 4 seconds. While it runs it has a record in `~/.claude/sessions/` with `"entrypoint": "sdk-cli"`. If you have tools that list live Claude sessions, have them skip those.
- **It pauses when you are not looking.** While the Herdr window is hidden, covered or minimized it asks nothing, and it reads again the moment the window is back.

The percent shown is the whole number in Claude Code's reply, which rounds up: 27.1% used is 28.

This method comes from [nozikov/herdr-usage-limits](https://github.com/nozikov/herdr-usage-limits). If you also want Codex, OpenCode or Antigravity, several Claude accounts, or a pace line, use that mod. This one does one thing: Claude's limits as dials.

## Install

Ask your Herdr agent: "add the mod at github.com/broken-byte/herdr-usage-dials to my sidebar, under the agents list".

Or by hand:

```sh
git clone https://github.com/broken-byte/herdr-usage-dials
herdr-usage-dials/install.sh
```

That copies the mod into `~/.config/herdr-app/mods/usage-dials`. Then give it a place in your layout: a block 86 px tall.

```json
{ "id": "usage-dials", "type": "block", "size": { "px": 86 }, "content": { "mod": "usage-dials" } }
```

Herdr's own layouts are replaced on every start, so if you use the default one, clone it first and edit the clone:

```sh
herdr-app do layout.clone '{"name":"main","as":"my-main"}'
```

In `~/.config/herdr-app/layouts/my-main.json`, put the block in the `sidebar` column's `children`, between `sidebar-lists` and `sidebar-footer`. The dials appear at once.

To see the art without waiting for real numbers, add `"props": { "demo": true }` to the block's `content`. It shows the sample numbers above and asks nothing.

## What it needs

- The Herdr desktop app. Built and used on 0.1.21.
- Claude Code, signed in with a Claude subscription. Seen working on 2.1.353 with a Max plan.
- macOS is what it runs on here. Linux should work, since the helper is plain `sh`, but nobody has tried it. Windows needs a `sh` to run the helper and is untested.

## Limits

- **`get_usage` is internal to Claude Code.** An update can change or remove it. The row then says "Usage unavailable". Open an issue if you see that.
- **A reply can come back empty.** It happened once in testing: a success with no limits in it. The mod keeps its last reading and tries again a minute later.
- **The numbers can be a few minutes old.** It reads every 5 minutes, and Claude Code can answer from a copy it kept. A dial goes grey once its number is more than 15 minutes old.
- **No reset times yet.** Each dial carries a hover label with its reset time, but on Herdr 0.1.21 the label has not been seen to appear, so don't count on it.
- **One Claude account:** the one your `claude` program is signed in to.
- **Which dials you get is up to your plan.** The mod draws what Claude Code reports. A plan without a per-model limit has two dials.

## Change the look

- **Size:** `RING` in `mods/usage-dials/main.js` is the dial in px. Change the block's height in your layout to match (the dial plus 22).
- **Thresholds:** `WARN_USED` and `CRIT_USED` at the top of `mods/usage-dials/rule.js`.
- **The ring itself:** thickness, radius and sweep are constants in `tools/make-gauges.mjs`. A Herdr mod can show a picture but not draw a shape, so the ring is one SVG per percent; `node tools/make-gauges.mjs` redraws all of them.
- **Colors** follow your theme: its green, yellow and red.

Run `./install.sh` again after a change.

## Tests

```sh
node --test test/
```

18 tests cover the logic in `rule.js`: reading the reply in its current and older shapes, the failures (no answer, a refusal, an empty answer), rounding, colors, stale and reset readings, the wording of times, and that the art on disk is what the generator draws. They need Node 20 or newer and nothing else.

The view itself, and the helper against a live Claude Code, are checked by eye in the app.

## License

MIT. `usage.sh` follows the method of nozikov/herdr-usage-limits, also MIT; see `NOTICE`.
