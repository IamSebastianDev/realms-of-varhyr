"""The turn button: a disc brooch of the migration period, bronze and garnet, with an iron cap to press. Run by build.mjs.

Three arcs of chevron-cut garnets stand for the phases and point the way the turn goes, clockwise. The pieces are rendered
apart so the game can light the garnets, let the cap glow and press it: the body, the cap, and for each side the light alone.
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
args.add_argument("--size", type=int, default=448)
args.add_argument("--samples", type=int, default=256)
args = args.parse_args(sys.argv[sys.argv.index("--") + 1 :])

# One unit is the radius of the dial. FRAME is how much the picture shows; mirrored in turn-dial.css as --frame.
FRAME, TILT = 2.5, math.radians(15)
PHASES = [math.radians(a) for a in (210, 90, -30)]  # main, combat, end
SPAN = math.radians(49)  # half of what one phase takes of the ring
INNER, OUTER = 0.665, 0.875  # the channel the garnets lie in
MIDDLE, TOP = (INNER + OUTER) / 2, 0.17
MEDAL = 0.812  # how far out the emblems sit
LIGHT = {"gold": "#ffa93f", "red": "#ff4426"}
CAST = 7.0

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
kit.rng = np.random.default_rng(5)
t0 = time.time()


# ── materials ────────────────────────────────────────────────────────────────
def glowing(name, color, rough, metal, bumpy, **extra):
    """A surface with a lamp in it that is off until `lamp` is turned up."""
    m = kit.Mat(name)
    cell = m.attr("tint")
    base = m.mix(1.0, color, m.ramp(cell, [(0, 0.55), (1, 1.5)]), "MULTIPLY")
    p = m.principled(base, rough, metal, m.bump(m.noise(bumpy, 2), 0.25, 0.008), **extra)
    n = m.math("MULTIPLY", m.ramp(m.noise(15, 3), [(0.3, 0.55), (0.7, 1.0)]), m.ramp(cell, [(0, 0.6), (1, 1.15)]))
    # Darker towards the walls of its cell, as if lit from the middle.
    n = m.math("MULTIPLY", n, m.ramp(m.ao(0.05), [(0.5, 0.12), (0.97, 1.0)]))
    lamp = m.nt.nodes.new("ShaderNodeValue")
    lamp.name = "lamp"
    lamp.outputs[0].default_value = 0
    # Seen directly a lamp stays mild, so stones keep their colour; what it throws on the metal around is stronger.
    eye = m.node("ShaderNodeLightPath").outputs["Is Camera Ray"]
    seen = m.math("SUBTRACT", CAST, m.math("MULTIPLY", eye, CAST - 1))
    m.put(p.inputs["Emission Strength"], m.math("MULTIPLY", m.math("MULTIPLY", n, lamp.outputs[0]), seen))
    return m.mat


def turn(mat, power, color):
    mat.node_tree.nodes["lamp"].outputs[0].default_value = power
    next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED").inputs["Emission Color"].default_value = kit.srgb(color)


bronze = kit.metal("bronze", "#b9975c", "#3a2a17", rough=0.32, scale=1.6)
worn = kit.metal("worn", "#83683f", "#2a1d10", rough=0.42, patina="#2f3a30", scale=1.6)
wire = kit.metal("wire", "#e3c07c", "#6a4a22", rough=0.26, scale=2)
iron = kit.metal("iron", "#3a3733", "#100f0e", rough=0.5, scale=1.4)
pit = kit.metal("pit", "#15110c", "#050403", rough=0.7)
garnets = [glowing(f"garnet{i}", "#5e130c", 0.14, 0.0, 60, Coat_Weight=0.6, Coat_Roughness=0.05) for i in range(3)]
signs = [glowing(f"sign{i}", "#f3d694", 0.36, 0.8, 30) for i in range(3)]
seam = glowing("seam", "#0a0705", 0.8, 0.0, 10)


# ── shapes ───────────────────────────────────────────────────────────────────
def plates(name, outlines, z, height, mat, bev=0.006):
    """Flat pieces cut to outlines [(x, y), ...], beveled."""
    V, F, T, base = [], [], [], 0
    for line in outlines:
        p = np.asarray(line, float)
        area = np.sum(p[:, 0] * np.roll(p[:, 1], -1) - np.roll(p[:, 0], -1) * p[:, 1])
        p, n = (p if area > 0 else p[::-1]), len(p)
        V += [np.c_[p, np.full(n, z)], np.c_[p, np.full(n, z + height)]]
        F += [[base + i for i in range(n)][::-1], [base + n + i for i in range(n)]]
        F += [[base + i, base + (i + 1) % n, base + n + (i + 1) % n, base + n + i] for i in range(n)]
        T.append(np.full(2 * n, kit.rng.random()))
        base += 2 * n
    ob = kit.mesh(name, np.concatenate(V), F, mat, attrs={"tint": np.concatenate(T)})
    return kit.bevel(ob, bev, 2, 30) if bev else ob


def chevron(a, r):
    """The angle at radius r of a cut through the channel; its tip points clockwise."""
    return a - 0.085 * (1 - np.abs(2 * (r - MIDDLE) / (OUTER - INNER)))


def cell(a, b, r0=INNER, r1=OUTER, steps=13):
    r = np.linspace(r0, r1, steps)
    one, two = chevron(a, r), chevron(b, r)[::-1]
    arc = lambda x, y, q: [(q * math.cos(t), q * math.sin(t)) for t in np.linspace(x, y, 7)[1:-1]]
    return [*zip(r * np.cos(one), r * np.sin(one)), *arc(one[-1], two[0], r1), *zip(r[::-1] * np.cos(two), r[::-1] * np.sin(two)), *arc(two[-1], one[0], r0)]


def bar(a, width, r0=INNER, r1=OUTER):
    return cell(a + width / 2, a - width / 2, r0, r1)


def beads(name, radius, z, size, count, mat):
    u, v = np.meshgrid(np.linspace(0, 2 * math.pi, 12, endpoint=False), np.linspace(0.02, math.pi - 0.02, 8))
    ball = np.stack([np.cos(u) * np.sin(v), np.sin(u) * np.sin(v), np.cos(v)], -1).reshape(-1, 3) * size
    quads = np.array([[i * 12 + j, (i + 1) * 12 + j, (i + 1) * 12 + (j + 1) % 12, i * 12 + (j + 1) % 12] for i in range(7) for j in range(12)])
    at = np.linspace(0, 2 * math.pi, count, endpoint=False)
    V = np.concatenate([ball + [radius * math.cos(a), radius * math.sin(a), z] for a in at])
    return kit.mesh(name, V, np.concatenate([quads + 96 * i for i in range(count)]), mat, None, True)


def twist(name, radius, z, thick, turns, mat, strands=2):
    """A ring of twisted wire."""
    parts = []
    for s in range(strands):
        t = np.linspace(0, 2 * math.pi, turns * 14 + 1)
        w = t * turns + 2 * math.pi * s / strands
        r = radius + thick * 0.55 * np.cos(w)
        parts.append(kit.tube(f"{name}{s}", np.stack([r * np.cos(t), r * np.sin(t), z + thick * 0.55 * np.sin(w)], 1), thick * 0.62, mat, seg=8))
    return parts


def at_phase(points, i, scale):
    """An emblem drawn around the origin, upright, moved to its medallion."""
    a = PHASES[i]
    return np.asarray(points) * scale + [MEDAL * math.cos(a), MEDAL * math.sin(a)]


# ── the body ─────────────────────────────────────────────────────────────────
R = 96 * 2
body = [
    kit.lathe("wall", [(0.985, 0.0), (1.0, 0.02), (1.0, 0.1), (0.985, 0.135), (0.955, 0.15), (0.945, 0.15)], iron, seg=R),
    kit.lathe("rim", [(0.95, 0.12), (0.955, 0.165), (0.945, 0.195), (0.925, 0.205), (0.9, 0.2), (0.885, 0.185), (OUTER, 0.18), (OUTER, 0.08)], bronze, seg=R),
    beads("beads", 0.968, 0.158, 0.0205, 132, wire),
    kit.lathe("floor", [(OUTER + 0.01, 0.1), (INNER - 0.01, 0.1)], pit, seg=R),
    kit.lathe("inner", [(INNER, 0.08), (INNER, 0.18), (0.652, 0.192), (0.63, 0.19), (0.618, 0.17), (0.615, 0.0)], bronze, seg=R),
    *twist("cord", 0.642, 0.198, 0.0135, 64, wire),
    kit.lathe("well", [(0.62, 0.03), (0.0, 0.03)], pit, seg=R),
]
glow_ring = kit.lathe("seam", [(0.614, 0.06), (0.598, 0.06)], seam, seg=R)
body.append(glow_ring)
for i, a in enumerate(PHASES):
    cuts = np.linspace(a + SPAN, a - SPAN, 13)
    body.append(plates(f"stones{i}", [cell(p, q) for p, q in zip(cuts, cuts[1:])], 0.09, TOP - 0.098, garnets[i], 0.008))
    body.append(plates(f"cloisons{i}", [bar(c, 0.017) for c in cuts], 0.09, TOP - 0.084, wire, 0.003))
    # The bridge to the next phase, with a stud.
    gap = 2 * math.pi / 3 - 2 * SPAN
    body.append(plates(f"bridge{i}", [cell(a - SPAN, a - SPAN - gap)], 0.09, TOP - 0.08, worn, 0.008))
    b = a - SPAN - gap / 2 - 0.045
    at = (MIDDLE * math.cos(b), MIDDLE * math.sin(b), TOP + 0.005)
    body.append(kit.lathe(f"collar{i}", [(0.052, 0.0), (0.052, 0.012), (0.043, 0.02), (0.035, 0.012)], wire, at, 36))
    body.append(kit.lathe(f"stud{i}", [(0.037 * math.cos(t), 0.034 * math.sin(t)) for t in np.linspace(0, 1.56, 9)], bronze, at, 36))
    # The medallion with the emblem of the phase.
    at = (MEDAL * math.cos(a), MEDAL * math.sin(a), 0.012)
    body.append(kit.lathe(f"medal{i}", [(0.2, 0.0), (0.2, 0.2), (0.193, 0.222), (0.18, 0.228), (0.168, 0.218), (0.163, 0.196)], bronze, at, 80))
    body.append(kit.lathe(f"field{i}", [(0.165, 0.198), (0.0, 0.198)], pit, at, 80))

star = [(math.cos(t) * r, math.sin(t) * r) for t, r in ((k * math.pi / 16 + math.pi / 2, 1 / (1 + 2.6 * abs(math.sin(2 * k * math.pi / 16)) ** 0.7)) for k in range(32))]
moon = [(math.cos(t), math.sin(t)) for t in np.linspace(math.radians(52), math.radians(322), 40)]
tip, end = np.array(moon[0]), np.array(moon[-1])
inner_center = np.array([0.46, 0.17])
a0, a1 = (math.atan2(*(p - inner_center)[::-1]) for p in (end, tip))
q = np.linalg.norm(tip - inner_center)
moon += [tuple(inner_center + q * np.array([math.cos(t), math.sin(t)])) for t in np.linspace(a0 % (2 * math.pi), a1 % (2 * math.pi), 30)[1:-1]]
blade = [(-0.11, -0.52), (0.11, -0.52), (0.11, 0.78), (0.0, 1.05), (-0.11, 0.78)]
guard = [(-0.36, -0.62), (0.36, -0.62), (0.36, -0.44), (-0.36, -0.44)]
grip = [(-0.07, -0.95), (0.07, -0.95), (0.07, -0.58), (-0.07, -0.58)]
knob = [(0.14 * math.cos(t), 0.14 * math.sin(t) - 1.0) for t in np.linspace(0, 2 * math.pi, 14, endpoint=False)]
body.append(plates("star", [at_phase(star, 0, 0.158)], 0.208, 0.034, signs[0], 0.009))
for k, lean in enumerate((math.radians(40), math.radians(-40))):
    parts = [at_phase(kit.rot2(p, lean), 1, 0.142) for p in (blade, guard, grip, knob)]
    body.append(plates(f"sword{k}", parts, 0.208 + 0.012 * k, 0.026, signs[1], 0.005))
body.append(plates("moon", [at_phase(np.array(moon) - [0.08, 0.0], 2, 0.118)], 0.208, 0.034, signs[2], 0.009))

# ── the cap ──────────────────────────────────────────────────────────────────
dome = [(0.52 * k / 24, 0.236 + 0.085 * (1 - (k / 24) ** 2)) for k in range(24, -1, -1)]
hammered = kit.Mat("hammered")
dents = hammered.node("ShaderNodeTexVoronoi", {"feature": "SMOOTH_F1"}, Vector=hammered.pos, Scale=13.0, Smoothness=0.9).outputs[0]
grain = hammered.noise(5, 6, 0.65)
tone = hammered.mix(hammered.ramp(hammered.ao(0.05), [(0.4, 1.0), (0.9, 0.0)]), hammered.ramp(grain, [(0.3, "#191715"), (0.7, "#2b2825")]), "#0a0908")
hammered.principled(tone, hammered.math("ADD", hammered.math("MULTIPLY", grain, 0.2), 0.3), 0.95, hammered.bump(dents, 0.1, 0.03, hammered.bump(hammered.noise(70, 3), 0.08, 0.005)))
cap = [
    kit.lathe("side", [(0.594, 0.04), (0.594, 0.2), (0.588, 0.232), (0.572, 0.25), (0.55, 0.256), (0.532, 0.25), (0.522, 0.238)], bronze, seg=R),
    *twist("lace", 0.553, 0.258, 0.0095, 72, wire),
    kit.lathe("dome", [(0.526, 0.23), *dome], hammered.mat, seg=R),
    beads("dots", 0.497, 0.2435, 0.0072, 96, wire),
]

# ── light, table and camera ──────────────────────────────────────────────────
table_mat = kit.Mat("table")
table_mat.principled("#2a241c", 0.9)
table = kit.mesh("table", [[-9, -9, 0], [9, -9, 0], [9, 9, 0], [-9, 9, 0]], [[0, 1, 2, 3]], table_mat.mat)

w = scene.world = bpy.data.worlds.new("world")
w.use_nodes = True
nt = w.node_tree
nt.nodes.clear()
tc, sep, ramp, bg, out = (nt.nodes.new(k) for k in ("ShaderNodeTexCoord", "ShaderNodeSeparateXYZ", "ShaderNodeValToRGB", "ShaderNodeBackground", "ShaderNodeOutputWorld"))
nt.links.new(tc.outputs["Generated"], sep.inputs[0])
nt.links.new(sep.outputs[2], ramp.inputs[0])
els = ramp.color_ramp.elements
els[0].position, els[0].color, els[1].position, els[1].color = 0.1, kit.srgb("#c9a778"), 0.95, kit.srgb("#3d4654")
nt.links.new(ramp.outputs[0], bg.inputs[0])
nt.links.new(bg.outputs[0], out.inputs[0])


def panel(at, size, power, color):
    d = bpy.data.lights.new("panel", "AREA")
    d.shape, d.size, d.energy, d.color = "DISK", size, power, color
    o = kit.link(bpy.data.objects.new("panel", d))
    o.location = at
    o.rotation_euler = kit.Vector(at).to_track_quat("Z", "Y").to_euler()
    return o


lamps = [panel((-2.6, 2.9, 3.6), 1.5, 210, (1.0, 0.86, 0.68)), panel((3.4, 1.6, 2.2), 1.2, 45, (0.62, 0.76, 1.0)), panel((0.4, -4.2, 1.6), 1.6, 26, (1.0, 0.72, 0.45))]

cam = bpy.data.cameras.new("cam")
cam.type, cam.ortho_scale = "ORTHO", FRAME
co = kit.link(bpy.data.objects.new("cam", cam))
co.location, co.rotation_euler = (0, -10 * math.sin(TILT), 10 * math.cos(TILT) + 0.16), (TILT, 0, 0)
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
r.resolution_x = r.resolution_y = args.size
r.image_settings.file_format, r.image_settings.color_mode, r.image_settings.color_depth = "PNG", "RGBA", "8"
os.makedirs(args.out, exist_ok=True)


def shoot(name, seen, day, lit=(), color="#ffffff"):
    """One picture. By day the pieces in `seen`, on nothing; otherwise everything in the dark with some lamps lit."""
    for ob in body + cap:
        ob.visible_camera = not day or ob in seen
    table.is_shadow_catcher, table.hide_render = day, day and seen is cap
    for o in lamps:
        o.hide_render = not day
    bg.inputs[1].default_value = 0.55 if day else 0.0
    r.film_transparent = day
    scene.view_settings.exposure = 1.05 if day else 0.0
    scene.view_settings.view_transform = "AgX" if day else "Standard"
    scene.view_settings.look = "AgX - Medium High Contrast" if day else "None"
    for m in (*garnets, *signs, seam):
        turn(m, 0, color)
    for m in signs if day else ():
        turn(m, 0.16, "#ffd990")  # a little light of their own, so they can be read when small
    for m, power in lit:
        turn(m, power, color)
    r.filepath = os.path.join(args.out, f"{name}.png")
    bpy.ops.render.render(write_still=True)
    if day:
        return
    # What is left of black is light: keep its colour and put its strength in alpha, faded out before the frame ends.
    img = bpy.data.images.load(r.filepath)
    img.colorspace_settings.name = "Non-Color"
    a = np.empty(args.size * args.size * 4, np.float32)
    img.pixels.foreach_get(a)
    a = a.reshape(args.size, args.size, 4)
    x, y = np.meshgrid(np.linspace(-1, 1, args.size), np.linspace(-1, 1, args.size))
    strength = np.clip((a[..., :3].max(-1) - 0.012) / 0.988, 0, 1)
    a[..., :3] /= np.maximum(a[..., :3].max(-1, keepdims=True), 1e-4)
    a[..., 3] = strength * kit.smooth(1.0, 0.8, np.hypot(x, y))
    res = bpy.data.images.new(name, args.size, args.size, alpha=True)
    res.colorspace_settings.name, res.alpha_mode = "Non-Color", "CHANNEL_PACKED"
    res.pixels.foreach_set(a.ravel())
    res.filepath_raw, res.file_format = r.filepath, "PNG"
    res.save()


shoot("body", body, True)
shoot("cap", cap, True)
for side, color in LIGHT.items():
    for i in range(3):
        shoot(f"{side}-{i}", None, False, [(garnets[i], 1.35), (signs[i], 1.25)], color)
    shoot(f"{side}-ready", None, False, [(seam, 3.6)], color)
print("DONE", round(time.time() - t0, 1), "s")
