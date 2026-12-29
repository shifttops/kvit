#!/bin/sh
# Runs a hook script with Node for agy: `sh hooks/run-node.sh hooks/<x>.mjs`.
# agy runs hook commands through `sh -c` without the user's shell profile. When the app is opened
# from the GUI (Antigravity IDE or app, not a terminal), nvm, fnm and Volta are missing from PATH and
# a bare `node` is not found. This finds Node itself and, if there is none, denies the call
# (fails closed) instead of letting a broken guard through.

pick_highest() { # newest of the given paths that exist, by version order
  for p in "$@"; do [ -x "$p" ] && echo "$p"; done | sort -V 2>/dev/null | tail -n 1
}

find_node() {
  command -v node 2>/dev/null && return 0
  # nvm: the default alias ("22", "v22.14.0", "lts/*", "node"), else the newest installed.
  nvm_dir="${NVM_DIR:-$HOME/.nvm}"
  if [ -d "$nvm_dir/versions/node" ]; then
    alias=$(cat "$nvm_dir/alias/default" 2>/dev/null)
    case "$alias" in
      v[0-9]* | [0-9]*) n=$(pick_highest "$nvm_dir"/versions/node/v"${alias#v}"*/bin/node) ;;
      *) n="" ;;
    esac
    [ -z "$n" ] && n=$(pick_highest "$nvm_dir"/versions/node/v*/bin/node)
    [ -n "$n" ] && { echo "$n"; return 0; }
  fi
  for n in \
    "$HOME/.volta/bin/node" \
    "$HOME/Library/Application Support/fnm/aliases/default/bin/node" \
    "${XDG_DATA_HOME:-$HOME/.local/share}/fnm/aliases/default/bin/node" \
    "$HOME/.fnm/aliases/default/bin/node" \
    /opt/homebrew/bin/node \
    /usr/local/bin/node \
    /usr/bin/node; do
    [ -x "$n" ] && { echo "$n"; return 0; }
  done
  return 1
}

if node_bin=$(find_node); then
  exec "$node_bin" "$@"
fi
cat >/dev/null # drain stdin
msg="Blocked: run-node.sh found no Node.js to run the guard hook, so it fails closed. Install Node or put it on PATH."
echo "{\"decision\":\"deny\",\"reason\":\"$msg\"}"
echo "$msg" >&2
exit 2
