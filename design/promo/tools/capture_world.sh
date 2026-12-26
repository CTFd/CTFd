#!/bin/bash
# Capture world shots (shots/world.html) as PNG sequences: capture_world.sh shot:seconds ...
# Output: <work>/shots/<shot>/00000.png ... Resumable (finished frames are kept).
here="$(cd "$(dirname "$0")" && pwd)"
# Work folder for frames, music and renders (outside the repo); override with PROMO_WORK.
W="${PROMO_WORK:-$(cygpath -m "$HOME")/Videos/IGT CTF promo (private)}"
board="file:///${W// /%20}/server/board.json"
page="file:///$(cygpath -m "$here/../shots/world.html" | sed 's/ /%20/g')"
echo '[{"t":0,"do":"eval","js":"go()"}]' > "$W/shots-go.json"
for spec in "$@"; do
  shot=${spec%%:*}; secs=${spec##*:}
  node "$here/capture.mjs" url="$page?shot=$shot&board=$board" out="$W/shots/$shot" dur=$secs fps=30 gpu=1 \
    settle=300 ready="document.title==='ready'" actions="$W/shots-go.json" | grep -E "done|exception|error"
done
