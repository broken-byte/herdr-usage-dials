#!/bin/sh
# Copies the usage-dials mod into Herdr. Run it again after every change here:
# Herdr reloads the mod when its files change. It does not touch your layout;
# the README says how to give the dials a place in it.
set -eu
here=$(cd "$(dirname "$0")" && pwd)
app_home="${HERDR_APP_HOME:-$HOME/.config/herdr-app}"
[ -d "$app_home" ] || { echo "install: no Herdr folder at $app_home" >&2; exit 1; }

# Copied, not linked: Herdr's svg() doesn't follow a symlink out of its home.
# Herdr's own files in the folder (type definitions, editor settings) are left alone.
mkdir -p "$app_home/mods/usage-dials"
rsync -a --delete --exclude '*.d.ts' --exclude jsconfig.json \
  "$here/mods/usage-dials/" "$app_home/mods/usage-dials/"
echo "installed the usage-dials mod in $app_home/mods"

command -v claude >/dev/null 2>&1 || [ -x /opt/homebrew/bin/claude ] || [ -x "$HOME/.local/bin/claude" ] || [ -x /usr/local/bin/claude ] ||
  echo "note: the claude program wasn't found; the dials ask it for their numbers (https://claude.com/claude-code)"
if command -v herdr-app >/dev/null 2>&1; then herdr-app check "$app_home/mods/usage-dials"; fi
