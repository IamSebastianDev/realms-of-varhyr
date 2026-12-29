"""The plates one presses in the menus, of the same bronze as the turn dial. Run by build.mjs.

Each picture is cut into nine by the stylesheet (forged.css): the corners keep their shape, what lies between is stretched.
So the light comes from straight above the edge and nothing along a side may repeat.
"""
import argparse
import math
import os
import sys
import time

import bpy
import numpy as np

sys.path.insert(0, os.path.dirname(__file__))
import kit  # noqa: E402

args = argparse.ArgumentParser()
args.add_argument("out")
args.add_argument("--samples", type=int, default=160)
args = args.parse_args(sys.argv[sys.argv.index("--") + 1 :])

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
kit.rng = np.random.default_rng(3)
t0 = time.time()

bronze = kit.metal("bronze", "#b39a68", "#4a3a24", rough=0.34, scale=0.8)
wire = kit.metal("wire", "#dcc288", "#6f5630", rough=0.28, scale=0.8)
aged = kit.metal("aged", "#7d6947", "#2e2417", rough=0.42, scale=0.8)
pit = kit.metal("pit", "#15110c", "#050403", rough=0.7)


def face(name, light, dark, rough, dents=0.0):
    """Metal for the wide middle: brushed along the plate, so stretching it does not show."""
    m = kit.Mat(name)
    along = m.node("ShaderNodeMapping")
    m.put(along.inputs[0], m.pos)
    along.inputs["Scale"].default_value = (0.35, 7, 1)
    brushed = m.noise(3, 6, 0.6, along.outputs[0])
    n = None
    if dents:
        n = m.bump(m.node("ShaderNodeTexVoronoi", {"feature": "SMOOTH_F1"}, Vector=m.pos, Scale=8.0, Smoothness=0.95).outputs[0], dents, 0.02)
    m.principled(m.ramp(brushed, [(0.3, dark), (0.7, light)]), m.math("ADD", m.math("MULTIPLY", brushed, 0.12), rough), 0.95, m.bump(brushed, 0.04, 0.006, n))
    return m.mat


gilt = face("gilt", "#dcb972", "#cba258", 0.34)
iron = face("iron", "#2c2a28", "#211f1e", 0.36, 0.05)
warm = face("warm", "#4b3d29", "#382c1d", 0.38, 0.04)
blood = face("blood", "#7c2c22", "#5a1c17", 0.36, 0.04)
enamel = face("enamel", "#171513", "#100f0d", 0.4)


# ── outlines: how a plate looks from above, drawn in by `d` ──────────────────
def bitten(w, h, bite):
    """A rectangle with a round bite out of every corner."""

    def at(d):
        r, line = bite + d, []
        start = math.asin(d / r)
        for sx, sy in ((1, 1), (-1, 1), (-1, -1), (1, -1)):
            t = np.linspace(start, math.pi / 2 - start, 12)
            arc = np.c_[sx * (w / 2 - r * np.cos(t)), sy * (h / 2 - r * np.sin(t))]
            line.append(arc if sx * sy < 0 else arc[::-1])
        return np.concatenate(line)[::-1]

    return at


def rounded(w, h, r):
    def at(d):
        q, line = max(r - d, 0.002), []
        for k, (sx, sy) in enumerate(((1, 1), (-1, 1), (-1, -1), (1, -1))):
            t = np.linspace(0, math.pi / 2, 8) + k * math.pi / 2
            line.append(np.c_[sx * (w / 2 - d - q) + q * np.cos(t), sy * (h / 2 - d - q) + q * np.sin(t)])
        return np.concatenate(line)

    return at


def diamond(size):
    square = rounded(size, size, 0.03)
    return lambda d: np.array([kit.rot2(p, math.pi / 4) for p in square(d)]).reshape(-1, 2)


def moulding(name, outline, profile, mat, closed=False):
    """Follows the outline with a profile [(how far in, how high), ...]; `closed` fills what is left in the middle."""
    loops = [np.c_[outline(d), np.full(len(outline(d)), z)] for d, z in profile]
    n = len(loops[0])
    faces = [[a * n + i, a * n + (i + 1) % n, (a + 1) * n + (i + 1) % n, (a + 1) * n + i] for a in range(len(loops) - 1) for i in range(n)]
    if closed:
        faces.append([(len(loops) - 1) * n + i for i in range(n)])
    ob = kit.mesh(name, np.concatenate(loops), faces, mat, None, True)
    # The outlines run either way round; the light needs to know which side is up.
    bpy.context.view_layer.objects.active = ob
    ob.select_set(True)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.mesh.normals_make_consistent(inside=False)
    bpy.ops.object.mode_set(mode="OBJECT")
    ob.select_set(False)
    return ob


def cushion(d0, d1, z, rise, steps=14):
    return [(d0 + (d1 - d0) * k / steps, z + rise * (1 - (1 - k / steps) ** 2.2)) for k in range(steps + 1)]


def stud(x, y, z, r, mat):
    return kit.lathe("stud", [(r * math.cos(t), z + 0.8 * r * math.sin(t)) for t in np.linspace(0, 1.56, 10)], mat, (x, y, 0), 40)


# ── the pieces ───────────────────────────────────────────────────────────────
RIM = [(0, 0), (0, 0.05), (0.006, 0.068), (0.022, 0.082), (0.04, 0.08), (0.054, 0.062), (0.058, 0.03)]


def button(face, rise, beads):
    w, h, bite = 2.44, 0.94, 0.125
    line = bitten(w, h, bite)
    parts = [
        moulding("rim", line, RIM, bronze),
        moulding("groove", line, [(0.058, 0.03), (0.074, 0.03)], pit),
        moulding("fillet", line, [(0.074, 0.03), (0.076, 0.05), (0.084, 0.058), (0.092, 0.05), (0.094, 0.036)], wire),
        moulding("face", line, cushion(0.094, 0.29, 0.036, rise), face, True),
    ]
    if beads:
        at = 0.042
        parts += [stud(sx * (w / 2 - at), sy * (h / 2 - at), 0.0, 0.05, wire) for sx in (1, -1) for sy in (1, -1)]
    return parts, (2.5, 1.0)


def row(rim=bronze, lip=wire):
    w, h = 1.98, 0.82
    line = rounded(w, h, 0.05)
    parts = [
        moulding("rim", line, [(0, 0), (0, 0.03), (0.006, 0.042), (0.02, 0.048), (0.032, 0.04), (0.036, 0.0)], rim),
        moulding("lip", line, [(0.036, 0.0), (0.038, 0.02), (0.044, 0.024), (0.05, 0.018), (0.052, 0.0)], lip),
    ]
    return parts, (2.0, 0.84)


def socket():
    line = diamond(0.68)
    return [
        moulding("rim", line, [(0, 0), (0, 0.04), (0.008, 0.06), (0.028, 0.072), (0.046, 0.06), (0.052, 0.03)], bronze),
        moulding("fillet", line, [(0.052, 0.03), (0.056, 0.046), (0.064, 0.05), (0.072, 0.04), (0.074, 0.02)], wire),
        moulding("floor", line, [(0.074, 0.02), (0.16, 0.012)], enamel, True),
    ], (1.0, 1.0)


def round_button():
    """The cap of the turn dial, small: for what closes, turns a page or opens a menu."""
    seg = 128
    return [
        kit.lathe("side", [(0.47, 0.0), (0.47, 0.05), (0.46, 0.072), (0.44, 0.086), (0.415, 0.084), (0.395, 0.066), (0.39, 0.03)], bronze, seg=seg),
        kit.lathe("groove", [(0.39, 0.03), (0.372, 0.03)], pit, seg=seg),
        kit.lathe("fillet", [(0.372, 0.03), (0.37, 0.05), (0.36, 0.058), (0.35, 0.05), (0.348, 0.036)], wire, seg=seg),
        kit.lathe("dome", [(0.348 * k / 24, 0.036 + 0.03 * (1 - (k / 24) ** 2)) for k in range(24, -1, -1)], iron, seg=seg),
    ], (1.0, 1.0)


def lens(w, h, bow=1.7):
    """A long blade, pointed at both ends; it shrinks towards its spine."""
    def at(d):
        x = np.linspace(-1, 1, 60)
        y = (1 - np.abs(x)) ** bow
        k = max(0.0, 1 - 2 * d / h)
        top, low = np.c_[x * w / 2, y * k * h / 2], np.c_[x[::-1] * w / 2, -y[::-1] * k * h / 2]
        return np.r_[low[:-1], top[:-1]]
    return at


def mark():
    """The clasp on the rail of the header: two blades that run out into the rail, and a cut stone of gilt between them."""
    blade, stone = lens(3.7, 0.3), diamond(0.36)
    return [
        moulding("blades", blade, [(0, 0), (0.0, 0.02), (0.05, 0.05), (0.11, 0.09), (0.149, 0.1)], wire, True),
        moulding("collar", stone, [(0, 0.02), (0, 0.13), (0.012, 0.155), (0.034, 0.15), (0.044, 0.11)], aged),
        moulding("facets", stone, [(0.044, 0.11), (0.052, 0.15), (0.11, 0.2), (0.165, 0.25)], gilt, True),
    ], (3.8, 0.6)


def bead():
    return [kit.lathe("bead", [(0.46 * math.cos(t), 0.34 * math.sin(t)) for t in np.linspace(0, math.pi / 2, 24)], gilt, seg=96)], (1.0, 1.0)


# ── light and camera ─────────────────────────────────────────────────────────
w = scene.world = bpy.data.worlds.new("world")
w.use_nodes = True
nt = w.node_tree
nt.nodes.clear()
tc, sep, scale, ramp, bg, out = (nt.nodes.new(k) for k in ("ShaderNodeTexCoord", "ShaderNodeSeparateXYZ", "ShaderNodeMapRange", "ShaderNodeValToRGB", "ShaderNodeBackground", "ShaderNodeOutputWorld"))
nt.links.new(tc.outputs["Generated"], sep.inputs[0])
nt.links.new(sep.outputs[1], scale.inputs[0])
scale.inputs[1].default_value, scale.inputs[2].default_value = -1, 1
nt.links.new(scale.outputs[0], ramp.inputs[0])
els = ramp.color_ramp.elements
els[0].position, els[0].color, els[1].position, els[1].color = 0.12, kit.srgb("#241c15"), 0.86, kit.srgb("#fff0d8")
mid = els.new(0.5)
mid.color = kit.srgb("#a99578")
nt.links.new(ramp.outputs[0], bg.inputs[0])
nt.links.new(bg.outputs[0], out.inputs[0])
bg.inputs[1].default_value = 0.9


def sun(at, power, color):
    d = bpy.data.lights.new("sun", "SUN")
    d.energy, d.color, d.angle = power, color, 0.35
    o = kit.link(bpy.data.objects.new("sun", d))
    o.rotation_euler = kit.Vector(at).to_track_quat("Z", "Y").to_euler()


sun((-0.5, 1.5, 1.7), 3.2, (1.0, 0.92, 0.8))
sun((0.6, -1.4, 0.9), 0.5, (0.62, 0.76, 1.0))

cam = bpy.data.cameras.new("cam")
cam.type = "ORTHO"
co = kit.link(bpy.data.objects.new("cam", cam))
co.location = (0, 0, 5)
scene.camera = co

prefs = bpy.context.preferences.addons["cycles"].preferences
prefs.compute_device_type = "METAL"
prefs.get_devices()
for d in prefs.devices:
    d.use = d.type == "METAL"
scene.render.engine = "CYCLES"
c = scene.cycles
c.device, c.samples, c.use_denoising, c.denoiser = "GPU", args.samples, True, "OPENIMAGEDENOISE"
c.max_bounces, c.sample_clamp_indirect = 6, 5
c.caustics_reflective = c.caustics_refractive = False
r = scene.render
r.film_transparent = True
r.image_settings.file_format, r.image_settings.color_mode, r.image_settings.color_depth = "PNG", "RGBA", "8"
scene.view_settings.view_transform, scene.view_settings.look = "AgX", "AgX - Medium High Contrast"
os.makedirs(args.out, exist_ok=True)

PIECES = {
    "main": (button(gilt, 0.05, True), 0.95, 176),
    "second": (button(iron, 0.022, False), 1.0, 176),
    "chosen": (button(warm, 0.022, False), 1.0, 176),
    "danger": (button(blood, 0.05, True), 1.0, 176),
    "round": (round_button(), 0.95, 132),
    "mark": (mark(), 0.9, 96),
    "bead": (bead(), 0.8, 64),
    "row": (row(), 0.95, 264),
    "panel": (row(aged, aged), 0.7, 264),
    "socket": (socket(), 0.95, 176),
}
for name, ((parts, (wide, tall)), exposure, unit) in PIECES.items():
    for _, ((others, _), _, _) in PIECES.items():
        for ob in others:
            ob.hide_render = others is not parts
    r.resolution_x, r.resolution_y = round(wide * unit), round(tall * unit)
    cam.ortho_scale = max(wide, tall)
    scene.view_settings.exposure = exposure
    r.filepath = os.path.join(args.out, f"{name}.png")
    bpy.ops.render.render(write_still=True)
print("DONE", round(time.time() - t0, 1), "s")
