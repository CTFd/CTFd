#!/bin/bash
# Render the edit: index the shots, capture shots/film.html frame by frame, mux the mix.
# render_film.sh <version> [mix.wav] [seconds]   e.g. render_film.sh v2 "$W/music/mix-v2.wav" 65.9
# CUT=solo picks the individual-event titles.
# Output: <work>/film/<version>/#####.jpg and <work>/IGT-CTF-promo-<version>-PRIVATE.mp4
here="$(cd "$(dirname "$0")" && pwd)"
# Work folder for frames, music and renders (outside the repo); override with PROMO_WORK.
W="${PROMO_WORK:-$(cygpath -m "$HOME")/Videos/IGT CTF promo (private)}"
v=${1:-v1}; mix=${2:-$W/music/mix-v1.wav}; dur=${3:-64}
python - "$W/shots" <<'PY'
import os, sys, json
d = sys.argv[1]
c = {s: len([f for f in os.listdir(os.path.join(d, s)) if f.endswith(".png")]) - 1 for s in os.listdir(d) if os.path.isdir(os.path.join(d, s))}
json.dump(c, open(os.path.join(d, "counts.json"), "w"), indent=1); print("shots:", c)
PY
page="file:///$(cygpath -m "$here/../shots/film.html" | sed 's/ /%20/g')"
node "$here/capture.mjs" url="$page?work=file:///${W// /%20}&cut=${CUT:-teams}" out="$W/film/$v" dur=$dur fps=30 gpu=1 jpeg=94 \
  settle=500 ready="document.title==='ready'" actions="$W/shots-go.json" | grep -E "done|exception|error|frame [0-9]*0/"
"C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" -b --disable-autoexec -P "$here/encode.py" -- \
  frames="$W/film/$v" pattern="*.jpg" out="$W/IGT-CTF-promo-$v-PRIVATE.mp4" fps=30 audio="$mix" crf=17 preset=BEST 2>&1 | tail -1
ls -la "$W/IGT-CTF-promo-$v-PRIVATE.mp4"
