"""Direction mock: the CTF as a stylised archipelago (toon, ink outlines).

Every category is an island with its own biome; challenges are flags.
Run: blender -b --disable-autoexec -P design/vibrant/archipelago.py -- out=design/vibrant/out/world.png [preview=1]
"""

import math
import os
import sys

import bpy
import numpy as np

OPT = {"out": "design/vibrant/out/world.png", "seed": "11"}
if "--" in sys.argv:
    for kv in sys.argv[sys.argv.index("--") + 1 :]:
        if "=" in kv:
            k, v = kv.split("=", 1)
            OPT[k] = v
PREVIEW = OPT.get("preview") == "1"
W, H = (960, 540) if PREVIEW else (1920, 1080)
OUT = os.path.abspath(OPT["out"])
rng = np.random.default_rng(int(OPT["seed"]))


def lin(h):
    h = h.lstrip("#")
    c = [int(h[i : i + 2], 16) / 255 for i in (0, 2, 4)]
    return [x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c]


# ---------- palette: saturated, sunlit, no black ----------
DEEP = lin("#1f5f8b")
SEA = lin("#2f8fb5")
SHALLOW = lin("#62d3d0")
FOAM = lin("#f4fbf4")
SAND = lin("#f6d58e")
INK = lin("#1b1630")

# Each island: name, centre, radius, height, biome colours (low, mid, high)
ISLANDS = [
    ("Web",        (-13.0,  4.0), 6.0, 3.2, ("#7fd35b", "#3fa45a", "#2b7a54")),   # green city isle
    ("Pwn",        (  2.5,  8.5), 5.2, 6.5, ("#c9875a", "#8a4b3a", "#4a2c33")),   # volcano
    ("Crypto",     ( 15.0,  5.5), 5.5, 4.0, ("#d9f2ff", "#a9d9f5", "#ffffff")),   # glacier
    ("Reverse",    ( -6.0, -6.5), 5.0, 3.0, ("#f0b64f", "#d9873b", "#b5602e")),   # canyon mesa
    ("Forensics",  (  8.0, -6.0), 5.0, 2.6, ("#9ad86a", "#5bb86b", "#3e8f62")),   # jungle
    ("Misc",       ( 20.0, -7.5), 3.6, 2.2, ("#ffd36e", "#f79e5c", "#e86f5c")),   # small sunset isle
]

# ---------- terrain + sea in one heightfield ----------
SX, SY, N = 80.0, 56.0, 640
xs = np.linspace(-SX / 2 + 4, SX / 2 + 4, N)
ys = np.linspace(-SY / 2, SY / 2, int(N * SY / SX))
X, Y = np.meshgrid(xs, ys)


def noise(x, y, f, seed):
    r = np.random.default_rng(seed)
    lat = r.random((256, 256))
    gx, gy = x * f, y * f
    x0, y0 = np.floor(gx).astype(int), np.floor(gy).astype(int)
    fx, fy = gx - x0, gy - y0
    sx, sy = fx * fx * (3 - 2 * fx), fy * fy * (3 - 2 * fy)
    L = lambda i, j: lat[i % 256, j % 256]
    a, b, c, d = L(x0, y0), L(x0 + 1, y0), L(x0, y0 + 1), L(x0 + 1, y0 + 1)
    return a + (b - a) * sx + (c - a + (a - b + d - c) * sx) * sy


def fbm(x, y, f, seed, o=4):
    t, a, n = 0, 1, 0
    for i in range(o):
        t = t + a * noise(x, y, f * 2 ** i, seed + i)
        n += a
        a *= 0.5
    return t / n


Hf = np.full(X.shape, -1.6)
owner = np.full(X.shape, -1)
best = np.full(X.shape, 0.0)
for idx, (name, (cx, cy), r, h, _) in enumerate(ISLANDS):
    d = np.sqrt((X - cx) ** 2 + (Y - cy) ** 2)
    edge = r * (0.75 + 0.5 * fbm(X, Y, 0.18, 100 + idx))      # wobbly coast
    t = np.clip(1 - d / edge, 0, 1)
    bump = (t ** 1.6) * h * (0.75 + 0.5 * fbm(X, Y, 0.35, 200 + idx))
    if name == "Pwn":                                          # volcano with a crater
        bump = (t ** 2.2) * h - np.clip(0.9 - d, 0, 1) * 2.2
    if name == "Reverse":                                      # terraced mesa
        bump = np.floor(bump / 0.75) * 0.75 + (bump % 0.75) * 0.15
    island = bump - 0.9 + t * 1.2
    win = island > Hf
    owner[win & (t > 0)] = idx
    Hf = np.maximum(Hf, island)

seabed = Hf.copy()
Z = np.maximum(Hf, 0.0)                     # the sea is flat at 0

# ---------- vertex colours (toon bands, per biome) ----------
col = np.zeros(X.shape + (3,))
depth = np.clip(-seabed / 1.6, 0, 1)
sea_col = np.where(depth[..., None] < 0.18, SHALLOW, np.where(depth[..., None] < 0.5, SEA, DEEP))
col[:] = sea_col
foam = (seabed > -0.12) & (seabed <= 0.0)
col[foam] = FOAM
land = seabed > 0
sand = land & (seabed < 0.28)
col[sand] = SAND
for idx, (_, _, _, h, biome) in enumerate(ISLANDS):
    lo, mid, hi = (lin(c) for c in biome)
    m = land & ~sand & (owner == idx)
    rel = seabed / h
    col[m & (rel < 0.35)] = lo
    col[m & (rel >= 0.35) & (rel < 0.65)] = mid
    col[m & (rel >= 0.65)] = hi
# Lava in the crater.
cx, cy = ISLANDS[1][1]
crater = (np.sqrt((X - cx) ** 2 + (Y - cy) ** 2) < 0.95) & land
col[crater] = lin("#ff7a2f")

# ---------- mesh ----------
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
ny, nx = X.shape
verts = np.stack([X.ravel(), Y.ravel(), Z.ravel()], 1).astype(np.float32)
ii, jj = np.meshgrid(np.arange(ny - 1), np.arange(nx - 1), indexing="ij")
a = (ii * nx + jj).ravel()
quads = np.stack([a, a + 1, a + nx + 1, a + nx], 1).astype(np.int32)
me = bpy.data.meshes.new("world")
me.vertices.add(len(verts))
me.vertices.foreach_set("co", verts.ravel())
me.loops.add(quads.size)
me.loops.foreach_set("vertex_index", quads.ravel())
me.polygons.add(len(quads))
me.polygons.foreach_set("loop_start", np.arange(0, quads.size, 4, dtype=np.int32))
me.update(calc_edges=True)
attr = me.color_attributes.new("col", "FLOAT_COLOR", "POINT")
rgba = np.concatenate([col.reshape(-1, 3), np.ones((len(verts), 1))], 1).astype(np.float32)
attr.data.foreach_set("color", rgba.ravel())
ob = bpy.data.objects.new("world", me)
sc.collection.objects.link(ob)

# ---------- toon material: flat colour x stepped n.l ----------
SUN_DIR = np.array([-0.45, -0.55, 0.70])
SUN_DIR = SUN_DIR / np.linalg.norm(SUN_DIR)


def toon_material(name, color=None, use_attr=False):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    geo = nt.nodes.new("ShaderNodeNewGeometry")
    dot = nt.nodes.new("ShaderNodeVectorMath")
    dot.operation = "DOT_PRODUCT"
    dot.inputs[1].default_value = tuple(SUN_DIR)
    nt.links.new(geo.outputs["Normal"], dot.inputs[0])
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.interpolation = "CONSTANT"
    els = ramp.color_ramp.elements
    els[0].position, els[0].color = 0.0, (0.62, 0.6, 0.78, 1)     # shadow leans violet
    els[1].position, els[1].color = 0.25, (0.86, 0.85, 0.92, 1)
    e3 = els.new(0.62)
    e3.color = (1.0, 1.0, 1.0, 1)
    nt.links.new(dot.outputs["Value"], ramp.inputs["Fac"])
    mix = nt.nodes.new("ShaderNodeMix")
    mix.data_type = "RGBA"
    mix.blend_type = "MULTIPLY"
    mix.inputs["Factor"].default_value = 1.0
    if use_attr:
        ca = nt.nodes.new("ShaderNodeVertexColor")
        ca.layer_name = "col"
        nt.links.new(ca.outputs["Color"], mix.inputs["A"])
    else:
        mix.inputs["A"].default_value = (*color, 1)
    nt.links.new(ramp.outputs["Color"], mix.inputs["B"])
    em = nt.nodes.new("ShaderNodeEmission")
    nt.links.new(mix.outputs["Result"], em.inputs["Color"])
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    nt.links.new(em.outputs[0], out.inputs["Surface"])
    return m


ob.data.materials.append(toon_material("world", use_attr=True))


def height(x, y):
    i = int(np.clip((y - ys[0]) / (ys[-1] - ys[0]) * (ny - 1), 0, ny - 1))
    j = int(np.clip((x - xs[0]) / (xs[-1] - xs[0]) * (nx - 1), 0, nx - 1))
    return float(Z[i, j])


MATS = {}


def mat(hexc):
    if hexc not in MATS:
        MATS[hexc] = toon_material(hexc, lin(hexc))
    return MATS[hexc]


def add(prim, loc, mat_hex, **kw):
    getattr(bpy.ops.mesh, prim)(location=loc, **kw)
    o = bpy.context.object
    o.data.materials.append(mat(mat_hex))
    return o


# ---------- props: trees, city blocks, ice spires, flags ----------
def scatter(idx, n, fn, rmin=0.25, rmax=0.8):
    _, (cx, cy), r, h, _ = ISLANDS[idx]
    placed = 0
    tries = 0
    while placed < n and tries < n * 30:
        tries += 1
        ang = rng.random() * math.tau
        rad = r * (rmin + (rmax - rmin) * rng.random())
        x, y = cx + math.cos(ang) * rad, cy + math.sin(ang) * rad
        z = height(x, y)
        if z < 0.35:
            continue
        fn(x, y, z)
        placed += 1


def tree(x, y, z):
    s = 0.6 + rng.random() * 0.5
    add("primitive_cylinder_add", (x, y, z + 0.18 * s), "#7a4b35", radius=0.06 * s, depth=0.36 * s, vertices=6)
    add("primitive_cone_add", (x, y, z + 0.62 * s), "#2f9a4f", radius1=0.34 * s, depth=0.8 * s, vertices=7)


def block(x, y, z):
    hgt = 0.4 + rng.random() * 1.3
    c = rng.choice(["#ffe3a3", "#ff9f7a", "#8fd3ff", "#fff6e5"])
    o = add("primitive_cube_add", (x, y, z + hgt / 2), c, size=1)
    o.scale = (0.35 + rng.random() * 0.2, 0.35 + rng.random() * 0.2, hgt)
    o.rotation_euler.z = rng.random() * 0.4


def spire(x, y, z):
    s = 0.6 + rng.random() * 0.9
    o = add("primitive_cone_add", (x, y, z + 0.6 * s), "#bfe8ff", radius1=0.22 * s, depth=1.3 * s, vertices=4)
    o.rotation_euler.z = rng.random()


def palm(x, y, z):
    tree(x, y, z)


scatter(0, 16, block, 0.1, 0.55)
scatter(0, 10, tree, 0.4, 0.85)
scatter(2, 14, spire, 0.1, 0.7)
scatter(3, 6, tree, 0.5, 0.85)
scatter(4, 28, tree, 0.1, 0.85)
scatter(5, 5, tree, 0.2, 0.7)
scatter(1, 4, tree, 0.65, 0.9)


def flag(x, y, color, size=1.0):
    z = height(x, y)
    add("primitive_cylinder_add", (x, y, z + 0.7 * size), "#fff6e5", radius=0.04 * size, depth=1.4 * size, vertices=6)
    me = bpy.data.meshes.new("flag")
    s = 0.62 * size
    top = z + 1.38 * size
    me.from_pydata([(x, y, top), (x + s, y - s * 0.15, top - 0.05), (x + s, y - s * 0.15, top - s * 0.62),
                    (x, y, top - s * 0.55)], [], [[0, 1, 2, 3]])
    o = bpy.data.objects.new("flag", me)
    sc.collection.objects.link(o)
    o.data.materials.append(mat(color))
    # base disc
    add("primitive_cylinder_add", (x, y, z + 0.03), color, radius=0.34 * size, depth=0.06, vertices=16)


SOLVED, OPEN, BLOOD = "#ffc93c", "#ffffff", "#ff3b4e"
for idx, (_, (cx, cy), r, h, _) in enumerate(ISLANDS):
    k = 0
    tries = 0
    while k < 4 and tries < 200:
        tries += 1
        ang = rng.random() * math.tau
        rad = r * (0.15 + 0.5 * rng.random())
        x, y = cx + math.cos(ang) * rad, cy + math.sin(ang) * rad
        if height(x, y) < 0.4:
            continue
        c = BLOOD if (idx == 1 and k == 0) else (SOLVED if rng.random() < 0.45 else OPEN)
        flag(x, y, c, 1.35)
        k += 1

# ---------- wave glints on open water ----------
glint = 0
while glint < 170:
    x = xs[0] + rng.random() * (xs[-1] - xs[0])
    y = ys[0] + rng.random() * (ys[-1] - ys[0])
    i = int((y - ys[0]) / (ys[-1] - ys[0]) * (ny - 1))
    j = int((x - xs[0]) / (xs[-1] - xs[0]) * (nx - 1))
    if seabed[i, j] > -0.7:
        continue
    o = add("primitive_cylinder_add", (x, y, 0.02), "#8fd8ec", radius=1, depth=0.01, vertices=12)
    o.scale = (0.32 + rng.random() * 0.35, 0.05, 1)
    glint += 1

# ---------- fog of war: a cloud bank over the unexplored east ----------
for i in range(26):
    x = 23 + rng.random() * 12
    y = -14 + rng.random() * 26
    r = 1.2 + rng.random() * 1.6
    o = add("primitive_uv_sphere_add", (x, y, 2.6 + rng.random() * 1.2), "#ffffff", radius=r, segments=16, ring_count=10)
    o.scale.z = 0.55
for o in bpy.data.objects:
    if o.type == "MESH":
        for p in o.data.polygons:
            p.use_smooth = o.name.startswith("Sphere")

# ---------- outlines ----------
sc.render.use_freestyle = True
sc.render.line_thickness_mode = "ABSOLUTE"
sc.render.line_thickness = 1.6 if not PREVIEW else 1.1
vl = sc.view_layers[0]
ls = vl.freestyle_settings.linesets[0] if vl.freestyle_settings.linesets else vl.freestyle_settings.linesets.new("ink")
ls.select_by_visibility = True
ls.select_silhouette = True
ls.select_border = False
ls.select_crease = True
vl.freestyle_settings.crease_angle = math.radians(140)
if ls.linestyle is None:
    ls.linestyle = bpy.data.linestyles.new("ink")
ls.linestyle.color = tuple(INK)
ls.linestyle.thickness = 1.0

# ---------- camera: orthographic diorama ----------
cam = bpy.data.cameras.new("cam")
cam.type = "ORTHO"
cam.ortho_scale = 41
co = bpy.data.objects.new("cam", cam)
sc.collection.objects.link(co)
tgt = (4.0, 0.5, 0.0)
dist = 60
el, az = math.radians(42), math.radians(-28)
co.location = (tgt[0] + dist * math.cos(el) * math.sin(az), tgt[1] - dist * math.cos(el) * math.cos(az), dist * math.sin(el))
t = bpy.data.objects.new("t", None)
sc.collection.objects.link(t)
t.location = tgt
c = co.constraints.new("TRACK_TO")
c.target = t
c.track_axis = "TRACK_NEGATIVE_Z"
c.up_axis = "UP_Y"
sc.camera = co

# ---------- render ----------
sc.render.engine = "CYCLES"
sc.cycles.samples = 8 if PREVIEW else 24
sc.cycles.use_denoising = False
sc.view_settings.view_transform = "Standard"
world = bpy.data.worlds.new("w")
sc.world = world
world.use_nodes = True
world.node_tree.nodes["Background"].inputs["Color"].default_value = (*DEEP, 1)
sc.render.resolution_x, sc.render.resolution_y = W, H
sc.render.filter_size = 1.2
try:
    p = bpy.context.preferences.addons["cycles"].preferences
    p.compute_device_type = "OPTIX"
    p.get_devices()
    for d in p.devices:
        d.use = d.type == "OPTIX"
    sc.cycles.device = "GPU"
except Exception as e:
    print("[world] CPU:", e)
os.makedirs(os.path.dirname(OUT), exist_ok=True)
sc.render.filepath = OUT + ".part.png"
bpy.ops.render.render(write_still=True)
os.replace(OUT + ".part.png", OUT)
print("[world] wrote", OUT)
