#!/bin/sh
# Asks Claude Code for the plan's limits and prints its reply: one JSON line.
#
#   usage.sh <working folder>
#
# It starts the claude CLI in print mode with one control request (get_usage)
# and no prompt, so no turn starts and none of the plan is used. --safe-mode
# keeps hooks, MCP servers and plugins out of that run, and nothing is saved.
# Claude Code reads its own sign-in; this script never sees a credential.
#
# Exit 0 with the reply, 127 when claude isn't found, 1 on anything else.
#
# The method is from nozikov/herdr-usage-limits (MIT, (c) 2026 Anton Nozikov),
# helpers/claude-usage.sh. get_usage is internal to Claude Code and can change
# with an update: last seen working on 2.1.353.
NOT_INSTALLED=127
NO_REPLY=1
DEADLINE_S=25
LINGER_S=3
REQUEST='{"type":"control_request","request_id":"herdr-usage-dials","request":{"subtype":"get_usage","skip_behaviors":true}}'

dir=${1:?usage.sh needs a working folder}

CLAUDE=$(command -v claude 2>/dev/null)
if [ -z "$CLAUDE" ]; then
  for candidate in /opt/homebrew/bin/claude "$HOME/.local/bin/claude" /usr/local/bin/claude; do
    if [ -x "$candidate" ]; then CLAUDE=$candidate; break; fi
  done
fi
[ -n "$CLAUDE" ] || exit "$NOT_INSTALLED"

mkdir -p "$dir" && cd "$dir" || exit "$NO_REPLY"
in="$dir/request.$$"
out="$dir/reply.$$"
trap 'rm -f "$in" "$out"' EXIT
printf '%s\n' "$REQUEST" >"$in"

# The request comes from a regular file: at its end the CLI answers and quits.
"$CLAUDE" -p --safe-mode --no-session-persistence \
  --input-format stream-json --output-format stream-json --verbose \
  <"$in" >"$out" 2>/dev/null &
pid=$!

answered() { grep -q '"control_response"' "$out" 2>/dev/null; }
running() { kill -0 "$pid" 2>/dev/null; }

end=$(($(date +%s) + DEADLINE_S))
while [ "$(date +%s)" -lt "$end" ] && running && ! answered; do sleep 0.2; done

# Let it leave by itself, so it clears its own session record; then insist.
end=$(($(date +%s) + LINGER_S))
while [ "$(date +%s)" -lt "$end" ] && running; do sleep 0.2; done
kill "$pid" 2>/dev/null
wait "$pid" 2>/dev/null

grep -m1 '"control_response"' "$out" || exit "$NO_REPLY"
