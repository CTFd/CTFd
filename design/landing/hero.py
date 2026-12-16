"""IGT CTF landing hero: a surveyed relief at night.

Run headless:
  blender -b --disable-autoexec -P design/landing/hero.py -- out=design/landing/out/hero.png
Options (key=val after --): out, res=2560x1440, samples=96, seed=7, preview=1
"""

import math
import os
import sys

import bpy
import numpy as np

# ---------- options ----------
OPT = {"out": "design/landing/out/hero.png", "res": "2560x1440", "samples": "96", "seed": "7"}
if "--" in sys.argv:
    for kv in sys.argv[sys.argv.index("--") + 1 :]:
        if "=" in kv:
            k, v = kv.split("=", 1)
            OPT[k] = v
PREVIEW = OPT.get("preview") == "1"
W, H = (960, 540) if PREVIEW else map(int, OPT["res"].split("x"))
SAMPLES = 24 if PREVIEW else int(OPT["samples"])
SEED = int(OPT["seed"])
OUT = os.path.abspath(OPT["out"])


def lin(hexstr):
    """sRGB hex to linear RGBA, so Standard view shows the hex as written."""
    h = hexstr.lstrip("#")
    out = []
    for i in (0, 2, 4):
        c = int(h[i : i + 2], 16) / 255
        out.append(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4)
    return (*out, 1.0)


INK = lin("#0c0d0b")
RELIEF = lin("#34352b")
PAPER = lin("#e8e2d0")
BRASS = lin("#c9a55a")
CRIMSON = lin("#b23a2c")

# ---------- scene ----------
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
sc.render.engine = "CYCLES"
sc.render.resolution_x, sc.render.resolution_y = W, H
sc.render.resolution_percentage = 100
sc.cycles.samples = SAMPLES
sc.cycles.use_denoising = True
sc.cycles.seed = SEED
sc.view_settings.view_transform = "Standard"
sc.view_settings.look = "None"
sc.render.image_settings.file_format = "PNG"
sc.render.image_settings.color_depth = "16"

try:
    prefs = bpy.context.preferences.addons["cycles"].preferences
    for kind in ("OPTIX", "CUDA"):
        try:
            prefs.compute_device_type = kind
            prefs.get_devices()
            if any(d.type == kind for d in prefs.devices):
                for d in prefs.devices:
                    d.use = d.type == kind
                sc.cycles.device = "GPU"
                print(f"[hero] rendering on {kind}")
                break
        except TypeError:
            continue
except Exception as e:  # CPU is fine, only slower
    print("[hero] GPU setup failed, using CPU:", e)

world = bpy.data.worlds.new("ink")
sc.world = world
world.use_nodes = True
bg = world.node_tree.nodes["Background"]
bg.inputs["Color"].default_value = INK
bg.inputs["Strength"].default_value = 1.0

# ---------- terrain ----------
rng = np.random.default_rng(SEED)
SX, SY = 44.0, 40.0           # world size (x across, y into the distance)
NX, NY = 520, 470
xs = np.linspace(-SX / 2, SX / 2, NX)
ys = np.linspace(-10.0, SY - 10.0, NY)
X, Y = np.meshgrid(xs, ys)


def value_noise(x, y, freq, rng):
    """Smooth value noise on a random lattice (bicubic-ish via smoothstep)."""
    gx, gy = x * freq, y * freq
    x0, y0 = np.floor(gx).astype(int), np.floor(gy).astype(int)
    fx, fy = gx - x0, gy - y0
    sx, sy = fx * fx * (3 - 2 * fx), fy * fy * (3 - 2 * fy)
    size = 512
    lat = rng.random((size, size))
    def L(i, j):
        return lat[i % size, j % size]
    a, b = L(x0, y0), L(x0 + 1, y0)
    c, d = L(x0, y0 + 1), L(x0 + 1, y0 + 1)
    return (a + (b - a) * sx) + ((c + (d - c) * sx) - (a + (b - a) * sx)) * sy


def fbm(x, y, octaves, base, rng):
    total, amp, norm = 0.0, 1.0, 0.0
    for o in range(octaves):
        total = total + amp * value_noise(x, y, base * 2 ** o, rng)
        norm += amp
        amp *= 0.5
    return total / norm


# Warp the domain a little so ridges do not line up with the grid.
wx = fbm(X, Y, 3, 0.05, rng) * 6
wy = fbm(X + 31, Y - 17, 3, 0.05, rng) * 6
base = fbm(X + wx, Y + wy, 6, 0.07, rng)
ridge = 1 - np.abs(fbm(X * 0.9 + wy, Y * 0.9 + wx, 5, 0.06, rng) * 2 - 1)
Z = base * 1.5 + ridge ** 2 * 1.1

# Named peaks: the map's "sites". Right half, so the left stays calm for text.
PEAKS = [  # x, y, height, radius
    (9.5, 9.0, 4.6, 2.6),
    (15.5, 15.0, 3.8, 3.0),
    (4.0, 19.5, 3.4, 3.2),
    (19.5, 5.0, 2.4, 2.2),
    (-4.5, 27.0, 3.2, 4.0),
    (12.5, 26.0, 3.0, 3.4),
]
for px, py, ph, pr in PEAKS:
    Z += ph * np.exp(-((X - px) ** 2 + (Y - py) ** 2) / (2 * pr * pr))

# Quiet the near-left foreground: a low plain under the title.
calm = np.clip((X + 2) / 14, 0, 1) * np.clip((Y + 4) / 18, 0.25, 1)
Z = Z * (0.35 + 0.65 * calm)
Z -= Z.min()


def height_at(x, y):
    i = int(np.clip((y - ys[0]) / (ys[-1] - ys[0]) * (NY - 1), 0, NY - 1))
    j = int(np.clip((x - xs[0]) / (xs[-1] - xs[0]) * (NX - 1), 0, NX - 1))
    return float(Z[i, j])


verts = np.stack([X.ravel(), Y.ravel(), Z.ravel()], axis=1)
ii, jj = np.meshgrid(np.arange(NY - 1), np.arange(NX - 1), indexing="ij")
a = (ii * NX + jj).ravel()
quads = np.stack([a, a + 1, a + NX + 1, a + NX], axis=1)

mesh = bpy.data.meshes.new("relief")
mesh.vertices.add(len(verts))
mesh.vertices.foreach_set("co", verts.astype(np.float32).ravel())
mesh.loops.add(quads.size)
mesh.loops.foreach_set("vertex_index", quads.astype(np.int32).ravel())
mesh.polygons.add(len(quads))
mesh.polygons.foreach_set("loop_start", (np.arange(len(quads)) * 4).astype(np.int32))
mesh.polygons.foreach_set("use_smooth", np.ones(len(quads), dtype=bool))
mesh.update(calc_edges=True)
mesh.validate()
relief = bpy.data.objects.new("relief", mesh)
sc.collection.objects.link(relief)

# ---------- relief material: hillshade + contour lines + graticule ----------
mat = bpy.data.materials.new("survey")
mat.use_nodes = True
nt = mat.node_tree
N = nt.nodes
Lk = nt.links
N.clear()


def node(kind, **props):
    n = N.new(kind)
    for k, v in props.items():
        setattr(n, k, v)
    return n


def math_node(op, a=None, b=None, clamp=False):
    n = node("ShaderNodeMath", operation=op, use_clamp=clamp)
    for idx, val in ((0, a), (1, b)):
        if val is None:
            continue
        if isinstance(val, (int, float)):
            n.inputs[idx].default_value = val
        else:
            Lk.new(val, n.inputs[idx])
    return n.outputs[0]


geo = node("ShaderNodeNewGeometry")
sep = node("ShaderNodeSeparateXYZ")
Lk.new(geo.outputs["Position"], sep.inputs[0])
nsep = node("ShaderNodeSeparateXYZ")
Lk.new(geo.outputs["Normal"], nsep.inputs[0])
px, py, pz = sep.outputs[0], sep.outputs[1], sep.outputs[2]
nz = nsep.outputs[2]

# slope = tan(angle) = sqrt(1 - nz^2) / nz
nz_c = math_node("MAXIMUM", nz, 0.02)
s2 = math_node("SUBTRACT", 1.0, math_node("MULTIPLY", nz_c, nz_c))
tan = math_node("MAXIMUM", math_node("DIVIDE", math_node("SQRT", math_node("MAXIMUM", s2, 0.0)), nz_c), 0.015)


def contour(spacing, width):
    """Line mask for contours every `spacing` in height, `width` in world units
    measured across the ground, so lines keep their weight on any slope."""
    h = math_node("DIVIDE", pz, spacing)
    f = math_node("FRACT", h)
    d = math_node("MINIMUM", f, math_node("SUBTRACT", 1.0, f))      # 0..0.5 in spacings
    horiz = math_node("DIVIDE", math_node("MULTIPLY", d, spacing), tan)
    mr = node("ShaderNodeMapRange", interpolation_type="SMOOTHSTEP")
    Lk.new(horiz, mr.inputs["Value"])
    mr.inputs["From Min"].default_value = width * 0.55
    mr.inputs["From Max"].default_value = width
    mr.inputs["To Min"].default_value = 1.0
    mr.inputs["To Max"].default_value = 0.0
    return mr.outputs["Result"]


def grid_line(coord, spacing, width):
    f = math_node("FRACT", math_node("DIVIDE", coord, spacing))
    d = math_node("MULTIPLY", math_node("MINIMUM", f, math_node("SUBTRACT", 1.0, f)), spacing)
    mr = node("ShaderNodeMapRange", interpolation_type="SMOOTHSTEP")
    Lk.new(d, mr.inputs["Value"])
    mr.inputs["From Min"].default_value = width * 0.5
    mr.inputs["From Max"].default_value = width
    mr.inputs["To Min"].default_value = 1.0
    mr.inputs["To Max"].default_value = 0.0
    return mr.outputs["Result"]


minor = contour(0.25, 0.022)
index = contour(1.25, 0.045)
graticule = math_node("MAXIMUM", grid_line(px, 4.0, 0.012), grid_line(py, 4.0, 0.012))

lines = math_node("MAXIMUM", math_node("MULTIPLY", minor, 0.32), index)
lines = math_node("MAXIMUM", lines, math_node("MULTIPLY", graticule, 0.12))

# Fade with distance from the camera, into the ink.
cam_data = node("ShaderNodeCameraData")
fade = node("ShaderNodeMapRange", interpolation_type="SMOOTHSTEP")
Lk.new(cam_data.outputs["View Distance"], fade.inputs["Value"])
fade.inputs["From Min"].default_value = 16.0
fade.inputs["From Max"].default_value = 58.0
fade.inputs["To Min"].default_value = 1.0
fade.inputs["To Max"].default_value = 0.0
fade_v = fade.outputs["Result"]

# Ground: dark diffuse relief, lit by the low sun (that is the hillshade).
diff = node("ShaderNodeBsdfDiffuse")
diff.inputs["Color"].default_value = RELIEF
# Lines: paper ink, a little emission so they read even in shadow.
emit = node("ShaderNodeEmission")
emit.inputs["Color"].default_value = PAPER
emit.inputs["Strength"].default_value = 0.55
line_diff = node("ShaderNodeBsdfDiffuse")
line_diff.inputs["Color"].default_value = PAPER
line_sh = node("ShaderNodeAddShader")
Lk.new(emit.outputs[0], line_sh.inputs[0])
Lk.new(line_diff.outputs[0], line_sh.inputs[1])

mix_lines = node("ShaderNodeMixShader")
Lk.new(math_node("MULTIPLY", lines, fade_v), mix_lines.inputs["Fac"])
Lk.new(diff.outputs[0], mix_lines.inputs[1])
Lk.new(line_sh.outputs[0], mix_lines.inputs[2])

# Distant ground sinks into the ink too.
ink_emit = node("ShaderNodeEmission")
ink_emit.inputs["Color"].default_value = INK
ink_emit.inputs["Strength"].default_value = 1.0
fog = node("ShaderNodeMixShader")
Lk.new(math_node("SUBTRACT", 1.0, fade_v), fog.inputs["Fac"])
Lk.new(mix_lines.outputs[0], fog.inputs[1])
Lk.new(ink_emit.outputs[0], fog.inputs[2])

out = node("ShaderNodeOutputMaterial")
Lk.new(fog.outputs[0], out.inputs["Surface"])
relief.data.materials.append(mat)


# ---------- survey markers on the peaks ----------
def flat_mat(name, color, emission=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = color
    b.inputs["Roughness"].default_value = 0.55
    b.inputs["Metallic"].default_value = 0.6
    if emission:
        b.inputs["Emission Color"].default_value = color
        b.inputs["Emission Strength"].default_value = emission
    return m


brass_m = flat_mat("brass", BRASS, 0.35)
crimson_m = flat_mat("crimson", CRIMSON, 0.4)


def marker(x, y, pennant_mat, pole_h=1.1, size=1.0):
    z = height_at(x, y)
    bpy.ops.mesh.primitive_cylinder_add(vertices=8, radius=0.025 * size, depth=pole_h * size,
                                        location=(x, y, z + pole_h * size / 2))
    pole = bpy.context.object
    pole.data.materials.append(brass_m)
    # Pennant: the same notched flag as the UI's first-blood mark.
    s = 0.42 * size
    top = z + pole_h * size
    pts = [(0, 0, 0), (s, 0, 0), (s, 0, -s * 0.9), (s * 0.5, 0, -s * 0.62), (0, 0, -s * 0.9)]
    me = bpy.data.meshes.new("pennant")
    me.from_pydata([(x + p[0], y + p[1], top + p[2]) for p in pts], [], [list(range(5))])
    ob = bpy.data.objects.new("pennant", me)
    sc.collection.objects.link(ob)
    ob.data.materials.append(pennant_mat)
    # Survey ring around the site, flat on the ground.
    bpy.ops.mesh.primitive_torus_add(major_radius=0.55 * size, minor_radius=0.012 * size,
                                     location=(x, y, z + 0.03))
    bpy.context.object.data.materials.append(brass_m)


for i, (x, y, h, r) in enumerate(PEAKS):
    marker(x, y, crimson_m if i == 0 else brass_m, size=1.0 if y < 20 else 1.6)

# ---------- light ----------
sun = bpy.data.lights.new("sun", "SUN")
sun.energy = 4.5
sun.color = (1.0, 0.93, 0.82)
sun.angle = math.radians(1.5)
sun_ob = bpy.data.objects.new("sun", sun)
sc.collection.objects.link(sun_ob)
sun_ob.rotation_euler = (math.radians(77), 0, math.radians(118))  # low, from the right

fill = bpy.data.lights.new("fill", "SUN")
fill.energy = 0.25
fill.color = (0.75, 0.82, 1.0)
fill_ob = bpy.data.objects.new("fill", fill)
sc.collection.objects.link(fill_ob)
fill_ob.rotation_euler = (math.radians(60), 0, math.radians(-120))

# ---------- camera ----------
cam = bpy.data.cameras.new("cam")
cam.lens = 35
cam.sensor_width = 36
cam_ob = bpy.data.objects.new("cam", cam)
sc.collection.objects.link(cam_ob)
cam_ob.location = (-3.0, -17.0, 10.5)
target = bpy.data.objects.new("target", None)
sc.collection.objects.link(target)
target.location = (7.5, 14.0, 0.5)
tc = cam_ob.constraints.new("TRACK_TO")
tc.target = target
tc.track_axis = "TRACK_NEGATIVE_Z"
tc.up_axis = "UP_Y"
sc.camera = cam_ob

# ---------- render ----------
os.makedirs(os.path.dirname(OUT), exist_ok=True)
tmp = OUT + ".part.png"
sc.render.filepath = tmp
bpy.ops.render.render(write_still=True)
os.replace(tmp, OUT)  # atomic: a half-written file never takes the real name
print("[hero] wrote", OUT)
