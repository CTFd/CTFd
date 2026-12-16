# Contact sheet: chosen frames of a render, shrunk and tiled into one PNG, to review a whole shot at a glance
# (look for popping, flicker, noise, framing, continuity). Frames are found by number in names like f0123.png / frame_00123.jpg.
# Run: blender -b --disable-autoexec -P sheet.py -- dir=out/frames frames=0,40,80,120 out=sheet.png [cols=5] [shrink=4]
#      frames= also takes a range with a step: frames=0-1560:60
import bpy, os, sys, re, glob
import numpy as np
argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OPT = dict(a.split('=', 1) for a in argv if '=' in a)
DIR = os.path.abspath(OPT['dir']); COLS = int(OPT.get('cols', 5)); K = int(OPT.get('shrink', 4))
spec = OPT['frames']
if '-' in spec:
    a, rest = spec.split('-', 1); b, step = (rest.split(':') + ['1'])[:2]; want = list(range(int(a), int(b) + 1, int(step)))
else: want = [int(x) for x in spec.split(',')]
byn = {}
for p in glob.glob(os.path.join(DIR, '*')):
    m = re.search(r'(\d+)\.(png|jpg|jpeg|exr|tif)$', os.path.basename(p), re.I)
    if m: byn.setdefault(int(m.group(1)), p)
tiles = []
for n in want:
    if n not in byn: print('missing frame', n); continue
    im = bpy.data.images.load(byn[n]); w, h = im.size; a = np.empty(w * h * 4, np.float32); im.pixels.foreach_get(a); bpy.data.images.remove(im)
    tiles.append(a.reshape(h, w, 4)[::-K, ::K])                    # flip to top-down while shrinking
if not tiles: sys.exit('no frames found')
th, tw = tiles[0].shape[:2]; rows = (len(tiles) + COLS - 1) // COLS; g = 6
S = np.full((rows * (th + g), COLS * (tw + g), 4), 0.1, np.float32); S[..., 3] = 1
for i, t in enumerate(tiles):
    r, c = divmod(i, COLS); t = t[:th, :tw]; S[r * (th + g):r * (th + g) + t.shape[0], c * (tw + g):c * (tw + g) + t.shape[1]] = t
img = bpy.data.images.new('sheet', S.shape[1], S.shape[0]); img.pixels.foreach_set(S[::-1].ravel())
img.filepath_raw = os.path.abspath(OPT['out']); img.file_format = 'PNG'; img.save(); print('SHEET', os.path.abspath(OPT['out']), len(tiles), 'frames')
