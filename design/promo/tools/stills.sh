#!/bin/bash
# Stills of a world shot for framing: stills.sh <shot> <out dir> <t1> <t2> ... (1920x1080, GPU)
# Then a contact sheet: <out dir>/<shot>-sheet.jpg
here="$(cd "$(dirname "$0")" && pwd)"
shot=$1; out=$2; shift 2
# Work folder for frames, music and renders (outside the repo); override with PROMO_WORK.
W="${PROMO_WORK:-$(cygpath -m "$HOME")/Videos/IGT CTF promo (private)}"
board="file:///${W// /%20}/server/board.json"
mkdir -p "$out"
for t in "$@"; do
  node "$here/capture.mjs" url="file:///$(cygpath -m "$here/../shots/world.html" | sed 's/ /%20/g')?shot=$shot&at=$t&board=$board" \
    out="$out/$shot-$t" frames=1 gpu=1 settle=200 ready="document.title==='ready'" >/dev/null 2>&1 || echo "failed at $t"
done
python - "$out" "$shot" "$@" <<'PY'
import sys
from PIL import Image, ImageDraw
out, shot, ts = sys.argv[1], sys.argv[2], sys.argv[3:]
ims = [Image.open(f"{out}/{shot}-{t}/00000.png").convert("RGB").resize((640, 360)) for t in ts]
cols = min(3, len(ims)); rows = (len(ims) + cols - 1) // cols
s = Image.new("RGB", (640 * cols, 360 * rows), "white"); d = ImageDraw.Draw(s)
for i, (im, t) in enumerate(zip(ims, ts)):
    s.paste(im, ((i % cols) * 640, (i // cols) * 360)); d.text(((i % cols) * 640 + 8, (i // cols) * 360 + 6), f"{shot} t={t}", fill="red")
s.save(f"{out}/{shot}-sheet.jpg", quality=85)
PY
