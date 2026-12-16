#!/bin/bash
# The real-page takes on the film server (port 4001), signed in as the film player.
# real_takes.sh [take ...]   takes: landing board keepers scoreboard (default: all)
# CUT=solo films the keeper editor on the player page (the server seeded with --mode users).
here="$(cd "$(dirname "$0")" && pwd)"
# Work folder for frames, music and renders (outside the repo); override with PROMO_WORK.
W="${PROMO_WORK:-$(cygpath -m "$HOME")/Videos/IGT CTF promo (private)}"
PY="${IGT_PYTHON:-$(cygpath -m "$HOME")/.venvs/igt-ctfd/Scripts/python.exe}"
S="$here/../shots"
common=(login="$W/server/film-login.txt" w=1920 h=1080 fps=30 gpu=1 wall=end-4:52:30)
take() { node "$here/capture.mjs" "${common[@]}" "$@" | grep -E "done|exception|error|not ready"; }
for t in "${@:-landing board keepers scoreboard}"; do for t in $t; do case $t in
  landing) take url=http://127.0.0.1:4001/ out="$W/shots/landing" dur=9.7 settle=2500 actions="$S/landing.json" \
      ready="!!document.querySelector('.landing.is-live')" ;;
  board) "$PY" "$here/film_server.py" --work "$W/server" --reset | tail -1
      take url=http://127.0.0.1:4001/challenges out="$W/shots/board-take" dur=19.6 settle=3000 actions="$S/board-take.json" \
      ready="document.querySelector('.board-loading') && document.querySelector('.board-loading').style.display==='none'" ;;
  keepers) take url=http://127.0.0.1:4001/$( [ "${CUT:-teams}" = solo ] && echo user || echo team ) out="$W/shots/keepers-take" dur=5.9 settle=2000 actions="$S/keepers.json" \
      ready="!!document.querySelector('.keeper-card canvas')" ;;
  scoreboard) take url=http://127.0.0.1:4001/scoreboard out="$W/shots/scoreboard-take" dur=3.2 settle=3000 actions="$S/scoreboard.json" ;;
esac; done; done
