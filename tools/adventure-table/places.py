"""The places where cards change hands on an adventure, seen from above like the battlefields:

blender -b --factory-startup -P places.py -- spoils out/dir [--samples 160] [--width 2592]

The middle of each picture stays dark and even, because the cards are laid out there; what tells the place stands around it.
Writes <name>.png, and <name>.json with the fires in it: across and down in parts of the picture, and their size in parts of
its height. The game lights them.
"""
import argparse
import json
import math
import os
import sys
import time

import bpy
import numpy as np

here = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [here, os.path.join(here, "../battlefield")]
import kit  # noqa: E402
import sculpt  # noqa: E402
import studio  # noqa: E402
import table  # noqa: E402
from field import Land, glowing, paint  # noqa: E402
from kit import Mat, fbm, leaf, metal, smooth, stone, wood  # noqa: E402
from pieces import cloth, turn  # noqa: E402

ELEVATION, DISTANCE, FOCAL = math.radians(58), 12.5, 1090  # as in ../battlefield/render.py
# How far one sees from the middle of the cloth. The stage is 1600 x 900 and shows 430 above it; the rest is room for
# other window shapes (adventureMedia.ts lays the picture accordingly).
TOP, BOTTOM, SIDE = 590, 640, 1080


def middle(x, y):
    """Below 0 where the cards lie, then the distance from there."""
    dx, dy = np.abs(np.asarray(x, float)) - 6.2, np.abs(np.asarray(y, float)) - 2.7
    return np.hypot(np.maximum(dx, 0), np.maximum(dy, 0)) + np.minimum(np.maximum(dx, dy), 0)


def wool(name, dark, light, band=None):
    """Heavy cloth: `band` is a second colour woven along its border, read from the mesh's `edge`."""
    m = Mat(name)
    n, weave = m.noise(1.1, 6, 0.6), m.noise(95, 3, 0.6)
    col = m.ramp(n, [(0.3, dark), (0.72, light)])
    if band:
        edge = m.attr("edge")
        at = m.node("ShaderNodeSeparateXYZ")
        m.put(at.inputs[0], m.pos)
        along, across = (m.math("MULTIPLY", at.outputs[k], 15.0) for k in (0, 1))
        stitch = m.math("MULTIPLY", m.math("SINE", m.math("ADD", along, across)), m.math("SINE", m.math("SUBTRACT", along, across)))
        tooth = m.ramp(stitch, [(0.06, 0.0), (0.12, 1.0)])  # small lozenges, as from a tablet loom
        inside = m.ramp(edge, [(0.0, 0.0), (0.13, 0.0), (0.14, 1.0), (0.36, 1.0), (0.37, 0.0)])
        lines = m.math("MAXIMUM", m.ramp(edge, [(0.1, 0.0), (0.105, 1.0), (0.13, 1.0), (0.135, 0.0)]), m.ramp(edge, [(0.37, 0.0), (0.375, 1.0), (0.4, 1.0), (0.405, 0.0)]))
        worn = m.ramp(m.noise(2.2, 5, 0.65), [(0.3, 0.35), (0.6, 0.9)])
        col = m.mix(m.math("MULTIPLY", m.math("MAXIMUM", lines, m.math("MULTIPLY", inside, tooth)), worn), col, band)
    col = m.mix(0.4, col, m.ramp(weave, [(0.3, 0.3), (0.7, 0.7)]), "OVERLAY")
    col = m.mix(m.ramp(m.ao(0.35), [(0.35, 0.8), (0.95, 0.0)]), col, "#060403")
    lit = m.principled(col, 0.95, normal=m.bump(weave, 0.35, 0.012), Specular_IOR_Level=0.12, Sheen_Weight=0.25)
    cut = m.node("ShaderNodeMixShader", None, Fac=m.math("GREATER_THAN", m.attr("edge"), 0.0))
    m.nt.links.new(m.node("ShaderNodeBsdfTransparent").outputs[0], cut.inputs[1])
    m.nt.links.new(lit.outputs[0], cut.inputs[2])
    m.nt.links.new(cut.outputs[0], m.out.inputs[0])
    return m.mat


def spread(name, mat, ground, half, folds=1.0, seed=3, fray=0.12):
    """A cloth thrown over the ground, calm in the middle and in folds towards its edges."""
    w, d = half
    x, y = np.meshgrid(np.arange(-w - 0.4, w + 0.4, 0.035), np.arange(-d - 0.4, d + 0.4, 0.035))
    inner = np.minimum(w - np.abs(x), d - np.abs(y)) + fray * (fbm(x, y, 1.1, 4, seed) - 0.5) * 2 + 0.5 * (fbm(x, y, 0.22, 2, seed + 5) - 0.5)
    ridge = 1 - np.abs(2 * fbm(x + 0.6 * fbm(x, y, 0.4, 3, seed + 1), y, 0.55, 3, seed + 2) - 1)
    z = 0.05 + folds * (0.14 * smooth(1.6, 0.1, inner) + 0.035) * smooth(0.72, 1.0, ridge) + 0.012 * fbm(x, y, 2.4, 3, seed + 3)
    n, m = x.shape
    i = (np.arange(n - 1)[:, None] * m + np.arange(m - 1)[None]).ravel()
    F = np.stack([i, i + 1, i + m + 1, i + m], 1)
    F = F[(inner.ravel()[F] > 0).any(1)]
    top = np.stack([x, y, ground(x, y) + z * smooth(-0.05, 0.12, inner) + 0.01], -1)
    kit.mesh(name, top.reshape(-1, 3), F, mat, None, True, {"edge": inner.ravel()})
    return lambda px, py: np.minimum(w - np.abs(px), d - np.abs(py))


def helmet(iron, brass):
    """Four plates in a frame of bands, with a guard for the nose; it lies where it fell."""
    t = np.linspace(0, math.pi / 2, 12)
    parts = [kit.lathe("helm", [(0.3 * math.cos(a) ** 0.8 if a < 1.57 else 0, 0.42 * math.sin(a)) for a in t], iron, seg=36)]
    a = np.linspace(0, 2 * math.pi, 41)
    parts.append(kit.tube("brow", np.stack([0.305 * np.cos(a), 0.305 * np.sin(a), 0 * a + 0.02], 1), 0.026, brass, seg=8))
    for k in range(4):
        w = k * math.pi / 2 + math.pi / 4
        parts.append(kit.tube("band", np.array([(0.31 * math.cos(q) ** 0.8 * math.cos(w), 0.31 * math.cos(q) ** 0.8 * math.sin(w), 0.43 * math.sin(q)) for q in np.linspace(0, 1.5, 12)]), 0.02, brass, seg=7))
    parts.append(kit.blocks("nose", [(0, -0.31, -0.2, 0.06, 0.03, 0.24)], brass, 0.01))
    return parts


def arrow(shaft, feather, iron, long=0.95):
    q = np.array([(0, 0, 0), (0, 0, long)])
    parts = [kit.tube("arrow", q, 0.011, shaft, seg=6)]
    for k in range(3):
        a = k * 2.09
        c, s = math.cos(a), math.sin(a)
        parts.append(kit.mesh("flight", [(0, 0, long - 0.24), (0.05 * c, 0.05 * s, long - 0.2), (0.05 * c, 0.05 * s, long - 0.04), (0, 0, long - 0.02)], [[0, 1, 2, 3]], feather))
    return parts


def earth(name, dark, mid, light, damp="#17110b"):
    m = Mat(name)
    n, f = m.noise(1.1, 7, 0.62), m.noise(28, 6, 0.7)
    col = m.mix(0.5, m.ramp(n, [(0.3, dark), (0.52, mid), (0.74, light)]), m.ramp(f, [(0.3, 0.32), (0.7, 0.72)]), "OVERLAY")
    wet = m.ramp(m.noise(0.5, 5, 0.6), [(0.4, 0.85), (0.6, 0.0)])
    col = m.mix(wet, col, damp)
    col = m.mix(m.ramp(m.ao(0.2), [(0.4, 0.8), (0.9, 0.0)]), col, "#080604")
    h = m.math("ADD", m.math("MULTIPLY", f, 0.55), m.math("MULTIPLY", m.noise(7, 6, 0.65), 0.7))
    m.principled(col, m.mix(wet, 0.95, 0.5), normal=m.bump(h, 0.9, 0.06), Specular_IOR_Level=0.35)
    return m.mat


class Yard(Land):
    """The cards are laid out larger than on a battlefield, and so is everything beside them."""

    def put(self, parts, x, y, scale=1.0, yaw=0.0, pitch=0.0, roll=0.0, lift=0.0):
        super().put(parts, x, y, scale * 1.55, yaw, pitch, roll, lift * 1.55)


class Gear:
    def __init__(self):
        self.iron, self.steel = metal("iron", "#75726c", "#1d1a18", 0.42, patina="#54361f", scale=0.7), metal("steel", "#90918f", "#2c2b2a", 0.34, patina="#4d3520", scale=0.8)
        self.brass, self.silver = metal("brass", "#95733a", "#2e210f", 0.33, patina="#3a2c18"), metal("silver", "#b9b7b0", "#3a3733", 0.28)
        self.shaft, self.oak = wood("shaft", "#241a12", "#5b452e", axis="Z"), wood("oak", "#1c130b", "#54402a", axis="X")
        self.staves, self.turned = wood("staves", "#1c130b", "#4d3822", axis="Z"), wood("turned", "#1b110a", "#5a3f27", axis="X", scale=1.6)
        self.dark, self.horn = Mat("dark"), stone("horn", "#17120d", "#4b3b29", "#7d6a4c", bump=0.2, scale=1.5, crack=0)
        self.dark.principled("#050403", 0.95)
        self.dark = self.dark.mat
        self.leather = stone("leather", "#160e08", "#352214", "#4c3320", bump=0.3, crack=0, scale=2)
        self.clay = stone("clay", "#2c1a10", "#54331f", "#74492c", bump=0.25, crack=0, scale=1.4)
        self.wax, self.wick = table.tallow(), glowing("wick", "#ff7a20", 3.0, 1.0)


def grass(land, clear):
    """Trampled turf, thicker away from the middle."""
    dry, low = leaf("grass", "#3a3524", "#776c4b", patches=0.5, glow=0.35, sway=0.0), leaf("low", "#2e3320", "#565a3a", patches=0.5, glow=0.3, sway=0.0)
    tall, turf = kit.tufts("dry", dry, 9, 0.2, 0.007, 0.07, lean=1.0), kit.tufts("low", low, 8, 0.08, 0.008)
    wide = (-21, 21, -8.5, 17.5)
    land.sow("turf", turf, 900000, lambda x, y: clear(x, y) * smooth(-0.6, 1.2, middle(x, y)) * smooth(0.4, 0.62, fbm(x, y, 0.8, 5, 31)), bounds=wide)
    land.sow("tall", tall, 240000, lambda x, y: clear(x, y) * smooth(0.0, 1.8, middle(x, y)) * smooth(0.46, 0.68, fbm(x, y, 0.8, 5, 37)), bounds=wide)


def spoils(g):
    """After the fight: what was worth picking up, on the cloak of the one who lost."""
    ground = lambda x, y: 0.5 * smooth(1.0, 5.0, middle(x, y)) * fbm(x, y, 0.4, 3, 5) + 0.16 * (fbm(x, y, 0.9, 4, 2) - 0.5) * smooth(-0.5, 1.0, middle(x, y)) + 0.03 * fbm(x, y, 3, 3, 8)
    land = Yard(ground)
    kit.terrain("ground", earth("mud", "#1f1810", "#392c1d", "#4e3f2a"), ground, (-22, 22, -9, 18), 0.05)
    cloak = spread("cloak", wool("cloak", "#240a07", "#43150f", "#76592f"), ground, (6.3, 2.9), 1.1, 3)
    clear = lambda x, y: smooth(0.0, -0.15, cloak(x, y))
    grass(land, clear)
    fire = (8.0, 1.75)
    land.put(sculpt.fire_basket(g.iron, glowing("coals", "#ff5a10", 1.3, 6.0)), *fire, 0.95)
    land.flame(*fire, 0.92, 1.5, 85)
    red, blue, bone = (paint(n, a, "#80745a", swirl, 4) for n, a, swirl in (("red", "#4a1b17", 14.0), ("blue", "#1f2b36", 0.0), ("bone", "#2a2119", 8.0)))
    for face, x, y, size, yaw, pitch, roll, lift in ((red, -7.5, 2.15, 1.35, 20, 18, -10, 0.12), (blue, -8.3, -0.55, 1.2, 70, 6, 14, 0.08), (bone, 7.75, -2.35, 1.25, -30, 14, 10, 0.1), (red, 2.9, 4.25, 1.15, 10, 26, 0, 0.1), (blue, -3.4, 4.35, 1.1, -50, 20, 8, 0.1), (bone, -9.3, 3.7, 1.2, 0, 12, 12, 0.1)):
        land.put(sculpt.shield(face, g.iron), x, y, size, yaw, pitch, roll, lift)
    land.put(sculpt.sword(g.steel, g.brass, g.dark, g.leather, 2.0), -6.95, -2.9, 0.85, yaw=-78, pitch=86, lift=0.1)
    land.put(sculpt.sword(g.steel, g.iron, g.dark, g.leather, 2.1), 8.35, -0.2, 0.8, yaw=30, pitch=7, roll=-12, lift=1.0)
    land.put(helmet(g.iron, g.brass), -7.1, 0.85, 1.0, 40, 28, 30, 0.1)
    land.put(helmet(g.steel, g.brass), 7.15, -0.75, 0.95, -50, -14, -58, 0.2)
    land.put(helmet(g.iron, g.iron), 0.7, 4.1, 0.9, 20, 60, 10, 0.2)
    land.put(sculpt.axe(g.shaft, g.steel), -5.3, 4.0, 0.95, 40, 20, 6, 0.06)
    for x, y, yaw, pitch, roll in ((-8.9, 1.5, 10, 8, -14), (9.6, 3.1, 0, -10, 9), (-6.2, 4.9, 40, 14, 6), (1.7, 5.6, 0, -8, -10)):
        land.put(sculpt.spear(g.shaft, g.steel), x, y, 1.0, yaw, pitch, roll, -0.1)
    land.put(sculpt.chest(wood("chest", "#1a110a", "#54391f", axis="X"), g.iron), 5.45, 4.35, 1.15, -14, lift=0.02)
    land.put(table.bowl(g.turned, g.silver, 30), 6.9, 3.4, 0.3, 20)
    feather = leaf("feather", "#57503f", "#8b8268", glow=0.2, sway=0.0)
    for k in range(22):
        x, y = kit.rng.uniform(-9, 9), kit.rng.uniform(-3.8, 5.2)
        if middle(x, y) > 0.35:
            land.put(arrow(g.shaft, feather, g.iron), x, y, 0.8, 0, kit.rng.uniform(-34, -10), kit.rng.uniform(-24, 24), -0.12)
    stones = kit.rocks("stone", stone("slate", "#1e1d1a", "#3a362f", "#575044", bump=0.6), 6, 4)
    land.sow("grit", stones, 24000, lambda x, y: clear(x, y) * smooth(0.4, 0.7, fbm(x, y, 1.2, 5, 63)), (0.008, 0.05), 0.004)
    land.strew("litter", leaf("litter", "#2c1e11", "#6b4c28", glow=0.1, sway=0.0), 9000, lambda x, y: clear(x, y) * smooth(0.36, 0.6, fbm(x, y, 0.9, 4, 12)), 0.045)
    return {"sun": (-60, 27, 3.4, (1.0, 0.78, 0.58), 6), "sky": ("#626a75", 0.8), "exposure": 1.0}


def market(g):
    """A merchant's counter: planks, a good cloth, and the scales that decide the price."""
    flat = lambda x, y: 0 * np.asarray(x, float)
    land = Land(flat)
    table.tabletop()
    for ob in list(bpy.context.scene.objects):
        if ob.name.startswith("table"):
            ob.scale, ob.location = (0.42, 0.62, 0.42), (1.7, 3.2, 0)
            ob.rotation_euler[2] = math.pi / 2
    spread("cloth", wool("cloth", "#0d1416", "#1d2a2b", "#755c35"), flat, (7.35, 2.45), 0.5, 11, 0.03)
    dish = lambda: table.bowl(g.turned, g.silver, 30)
    land.put(dish(), -5.7, 3.25, 0.62, 10)
    land.put(dish(), 8.35, -1.35, 0.46, 80)
    # the scales, on their stand
    x, y = -8.35, 0.75
    post = [kit.lathe("stand", [(0, 0), (0.4, 0), (0.42, 0.05), (0.2, 0.12), (0.05, 0.2), (0.04, 1.35), (0.06, 1.42), (0, 1.46)], g.brass, seg=30)]
    q = np.linspace(-1, 1, 21)
    post.append(kit.tube("beam", np.stack([0.72 * q, 0 * q, 1.38 + 0.05 * q - 0.05 * q * q], 1), 0.022, g.brass, seg=8))
    for s in (-1, 1):
        top, low = np.array([0.72 * s, 0, 1.33 + 0.05 * s]), 0.5 + 0.1 * s
        post.append(kit.lathe("pan", [(0, low), (0.2, low + 0.02), (0.3, low + 0.09), (0.28, low + 0.1), (0.18, low + 0.04), (0, low + 0.025)], g.brass, (0.72 * s, 0, 0), 30))
        post += [kit.tube("cord", [top, (0.72 * s + 0.29 * math.cos(a), 0.29 * math.sin(a), low + 0.09)], 0.006, g.leather, seg=5) for a in (0.5, 2.6, 4.7)]
    post.append(kit.scatter_real("weighed", [(-0.72 + kit.rng.normal(0, 0.07), kit.rng.normal(0, 0.07), 0.45 + 0.02 * k) for k in range(7)], 0.07, g.silver))
    land.put(post, x, y, 1.15, 24)
    land.put(table.jug(g.clay), 8.6, 2.6, 0.5, -40)
    land.put(table.jug(g.clay), 7.5, 3.3, 0.38, 60)
    land.put(table.cup(g.turned, g.dark), 8.3, 1.25, 0.36, 0)
    land.put(sculpt.drinking_horn(g.horn, g.brass), 8.3, 0.0, 0.9, 160)
    land.put(table.armring(g.silver), -7.95, -1.35, 0.48)
    land.put(table.armring(g.brass), -8.0, -2.2, 0.4, 70)
    land.put([kit.scatter_real("spilt", [(kit.rng.normal(0, 0.24), kit.rng.normal(0, 0.2), 0.02) for _ in range(12)], 0.07, g.silver)], -4.6, 3.0)
    for k, (bx, by, w, col) in enumerate(((-3.3, 3.55, 1.9, "#4a1b17"), (-1.1, 3.75, 1.8, "#2b3a3d"), (1.1, 3.55, 1.95, "#5e4e30"), (3.0, 3.8, 1.6, "#3a2c22"), (-2.2, 4.4, 1.9, "#54452f"), (0.2, 4.5, 1.85, "#3d1a16"), (2.2, 4.4, 1.7, "#28332a"))):  # bolts of cloth along the back
        a = np.linspace(0, 1, 30)
        land.put([kit.tube("bolt", np.stack([w * (a - 0.5), 0.02 * np.sin(a * 7), 0 * a + 0.32], 1), 0.33 * (1 + 0.03 * np.sin(a * 40)) * np.where((a < 0.02) | (a > 0.98), 0.75, 1), cloth(f"bolt{k}", col), seg=26)], bx, by, 1.0, kit.rng.uniform(-5, 5))
    fur = leaf("fur", "#120e0b", "#584a3a", patches=0.8, glow=0.1, sway=0.0)
    hair = kit.tufts("hair", fur, 12, 0.17, 0.006, 0.08, lean=1.5)
    heap = lambda x, y: np.hypot((x - 5.3) * 0.72, y - 3.85) - 0.95 + 0.4 * (fbm(x, y, 1.3, 3, 9) - 0.5)
    pile = Land(lambda x, y: 0.4 * smooth(0.1, -0.7, heap(x, y)))
    pile.sow("fur", hair, 90000, lambda x, y: smooth(0.05, -0.05, heap(x, y)), (0.8, 1.35), 0.0, (3.2, 7.4, 2.4, 5.5))
    for bx, by, stands in ((-7.5, 3.1, ((0, 0, 0.6, 2.7), (0.85, -0.7, 0.42, 1.3), (-0.8, -0.5, 0.44, 1.8))), (7.9, -3.0, ((0, 0, 0.55, 2.0), (-0.9, 0.3, 0.42, 1.1)))):
        table.FLAMES.clear()
        _, parts = table.cluster("candles", 0, 0, stands, g.iron, g.wax, g.wick, g.turned)
        for light in [ob for ob in bpy.context.scene.objects if ob.type == "LIGHT" and not ob.get("kept")]:
            light["kept"], light.location, light.data.energy = True, (bx, by - 0.2, 1.7), 105
        land.put(parts, bx, by, 0.36)
        for fx, fy, fz, _ in table.FLAMES:
            kit.FIRES.append([bx + 0.36 * fx, by + 0.36 * fy, 0.36 * fz, 0.3])
    straw = leaf("straw", "#3b2d17", "#8d7443", glow=0.2, patches=0.8, sway=0.0)
    land.strew("straw", straw, 2600, lambda x, y: smooth(0.2, 0.7, middle(x, y)) * smooth(0.45, 0.7, fbm(x, y, 0.7, 4, 21)), 0.07, 0.07, (-12, 12, -6, 7), 0.02)
    return {"sun": (-46, 46, 1.7, (0.96, 0.94, 0.98), 16), "sky": ("#6a6864", 0.75), "exposure": 1.0}


def camp(g):
    """Night in the woods: a blanket by the fire, and time to think about what to carry on."""
    fire = (0.0, 4.35)
    ground = lambda x, y: (0.75 * smooth(1.6, 5.0, middle(x, y)) * fbm(x, y, 0.4, 3, 5) * smooth(0.9, 2.2, np.hypot(x - fire[0], y - fire[1])) + 0.05 * (fbm(x, y, 1.4, 4, 2) - 0.5))
    land = Yard(ground)
    kit.terrain("ground", earth("floor", "#1a140d", "#30261a", "#443726", "#100c08"), ground, (-22, 22, -9, 17), 0.05)
    blanket = spread("blanket", wool("blanket", "#1c1811", "#3a3326", "#7a3a24"), ground, (6.3, 2.75), 1.0, 21, 0.06)
    away = lambda x, y: smooth(0.0, -0.15, blanket(x, y)) * smooth(0.9, 1.3, np.hypot(x - fire[0], y - fire[1]))
    grass(land, away)
    # the fire
    x, y = fire
    slate, char = stone("hearth", "#1d1b19", "#3a3632", "#57514a", bump=0.8), stone("char", "#070605", "#17120f", "#2b231d", bump=1.0)
    ring = [(x + 0.86 * math.cos(a), y + 0.8 * math.sin(a), kit.rng.uniform(0.15, 0.22)) for a in np.arange(12) / 12 * 2 * math.pi]
    land.place_stones("kerb", kit.rocks("kerb", slate, 6, 4, 0.8), ring)
    for a, r, tilt in ((0.4, 0.07, 0.05), (1.5, 0.08, 0.09), (2.6, 0.065, 0.13), (3.3, 0.05, 0.16), (5.0, 0.06, 0.12)):
        c = np.array([math.cos(a), math.sin(a), 0])
        kit.tube("log", [np.array([x, y, 0.12 + tilt]) + c * q for q in (-0.5, -0.1, 0.48)], [r, r * 1.08, r * 0.9], char, seg=12)
    kit.scatter("embers", kit.rocks("coal", glowing("ember", "#ff4a0c", 1.6, 4.0), 4, 2), [(x + kit.rng.normal(0, 0.18), y + kit.rng.normal(0, 0.15), 0.1 + kit.rng.uniform(0, 0.05)) for _ in range(60)], scale=kit.rng.uniform(0.018, 0.045, 60))
    land.flame(x, y, 0.2, 1.7, 230)
    kit.light(x, y - 0.6, 2.3, (1.0, 0.5, 0.2), 420, 0.6)
    # seats around it, the pot, and the lords' things
    bark = stone("bark", "#19130e", "#3b2f23", "#574935", moss="#363c20", moss_amount=0.35, bump=1.2, scale=2.4)
    for sx, sy, a, long, r in ((-3.1, 4.0, 0.42, 2.3, 0.26), (3.2, 4.1, -0.38, 2.4, 0.28)):
        q = np.linspace(-0.5, 0.5, 14)
        px, py = sx + long * q * math.cos(a), sy + long * q * math.sin(a)
        kit.tube("seat", np.column_stack([px, py, ground(px, py) + 0.8 * r]), r * (1 + kit.rng.normal(0, 0.03, 14)), bark, seg=18)
    land.put(sculpt.cauldron(g.iron), -1.7, 4.85, 1.0, 20)
    canvas = cloth("canvas", "#6b6047")
    for s, yaw in ((-1, 24), (1, -20)):  # a tent on either side
        tall, wide, long = 1.7, 1.15, 2.6
        tent = []
        for k in (-1, 1):
            u, v = np.meshgrid(np.linspace(0, 1, 26), np.linspace(0, 1, 34))
            sag = 0.09 * np.sin(math.pi * u) * (0.6 + 0.4 * np.sin(v * math.pi * 3) ** 2)
            P = np.stack([k * (wide * u + 0.02) - k * sag, (v - 0.5) * long, tall * (1 - u) - sag * 0.6], -1)
            i = (np.arange(33)[:, None] * 26 + np.arange(25)[None]).ravel()
            ob = kit.mesh("canvas", P.reshape(-1, 3), np.stack([i, i + 1, i + 27, i + 26], 1), canvas, None, True)
            ob.modifiers.new("solid", "SOLIDIFY").thickness = 0.03
            tent.append(ob)
        for e in (-1, 1):
            tent += [kit.tube("pole", [(k * 0.22, e * long * 0.51, tall + 0.32), (-k * wide * 1.03, e * long * 0.51, 0)], 0.035, g.shaft, seg=8) for k in (-1, 1)]
        tent.append(kit.tube("ridge", [(0, -long * 0.56, tall), (0, long * 0.56, tall)], 0.035, g.shaft, seg=8))
        land.put(tent, 7.6 * s, 4.0, 0.86, yaw)
    fur = leaf("fur", "#17110d", "#5a4a38", patches=1.0, glow=0.12, sway=0.0)
    hair = kit.tufts("hair", fur, 12, 0.16, 0.006, 0.08, lean=1.5)
    skin = lambda x, y: np.hypot((x + 7.4) * 0.8, (y + 0.7) * 1.05) - 0.95 + 0.4 * (fbm(x, y, 1.3, 3, 9) - 0.5)
    bed = Land(lambda x, y: ground(x, y) + 0.1 * smooth(0.05, -0.4, skin(x, y)))
    bed.sow("bed", hair, 42000, lambda x, y: smooth(0.04, -0.05, skin(x, y)), (0.7, 1.25), 0.0, (-9.2, -5.6, -2.6, 1.2))
    land.put(sculpt.shield(paint("lord", "#4a1b17", "#80745a"), g.iron), -7.9, 0.35, 1.2, 30, 14, -12, 0.16)
    land.put(helmet(g.steel, g.brass), -7.3, -1.6, 0.95, 30, 8, 10, 0.1)
    land.put(sculpt.barrel(g.staves, g.iron), 8.2, 0.9, 1.1)
    land.put(sculpt.chest(wood("chest", "#1a110a", "#54391f", axis="X"), g.iron), 8.1, -1.0, 1.0, -74)
    land.put(table.cup(g.turned, g.dark), 7.15, 0.55, 0.22)
    land.put(sculpt.axe(g.shaft, g.steel), 4.7, 4.35, 0.8, -30, 24, -8, 0.2)
    land.put(sculpt.rope(g.leather, 0.24, 5), 7.6, -2.75, 0.9)
    stones = kit.rocks("stone", slate, 6, 4)
    land.sow("grit", stones, 16000, lambda x, y: away(x, y) * smooth(0.42, 0.7, fbm(x, y, 1.2, 5, 63)), (0.01, 0.07), 0.004)
    land.strew("litter", leaf("litter", "#2c1e11", "#7a5528", glow=0.12, sway=0.0), 22000, lambda x, y: away(x, y) * smooth(0.36, 0.6, fbm(x, y, 0.9, 4, 12)), 0.05)
    for k, (bx, by, r) in enumerate(((-10.2, 6.4, 0.6), (10.4, 6.0, 0.65), (-10.8, -3.4, 0.55), (10.6, -3.6, 0.55), (-4.6, 8.2, 0.5), (4.9, 8.4, 0.55))):
        land.bole(bark, bx, by, r, 4.0, 31 * k + 3)
    return {"sun": (-52, 44, 1.1, (0.62, 0.74, 1.0), 8), "sky": ("#35455c", 0.75), "exposure": 1.15}


def main():
    args = argparse.ArgumentParser()
    args.add_argument("place", choices=["spoils", "market", "camp"])
    args.add_argument("out")
    args.add_argument("--samples", type=int, default=160)
    args.add_argument("--width", type=int, default=2592)
    args = args.parse_args(sys.argv[sys.argv.index("--") + 1 :])
    os.makedirs(args.out, exist_ok=True)
    t0 = time.time()
    scene = studio.start(args.samples)
    spec = globals()[args.place](Gear())
    azimuth, elevation, power, color, softness = spec["sun"]
    az, el = math.radians(azimuth), math.radians(elevation)
    sun = bpy.data.lights.new("sun", "SUN")
    sun.energy, sun.color, sun.angle = power, color, math.radians(softness)
    ob = kit.link(bpy.data.objects.new("sun", sun))
    to_sun = kit.Vector((math.cos(el) * math.sin(az), math.cos(el) * math.cos(az), math.sin(el)))
    ob.rotation_euler = to_sun.to_track_quat("Z", "Y").to_euler()
    scene.world.use_nodes = True
    sky = scene.world.node_tree.nodes["Background"]
    sky.inputs[0].default_value, sky.inputs[1].default_value = kit.srgb(spec["sky"][0]), spec["sky"][1]
    scene.view_settings.exposure = spec["exposure"]
    wide, high = 2 * SIDE, TOP + BOTTOM
    cam = bpy.data.cameras.new("cam")
    cam.sensor_fit, cam.sensor_width, cam.lens, cam.shift_y = "HORIZONTAL", 36, FOCAL / wide * 36, (TOP - BOTTOM) / 2 / wide
    eye = kit.link(bpy.data.objects.new("cam", cam))
    eye.location = (0, -DISTANCE * math.cos(ELEVATION), DISTANCE * math.sin(ELEVATION))
    eye.rotation_euler = (math.pi / 2 - ELEVATION, 0, 0)
    scene.camera = eye
    scene.render.resolution_x, scene.render.resolution_y = args.width, round(args.width * high / wide)
    scene.render.image_settings.color_mode = "RGB"
    scene.render.filepath = os.path.join(args.out, args.place + ".png")
    print("BUILT", round(time.time() - t0, 1), flush=True)
    bpy.ops.render.render(write_still=True)

    fires = []
    for x, y, z, size in kit.FIRES:
        away = y * math.cos(ELEVATION) - z * math.sin(ELEVATION) + DISTANCE
        up = y * math.sin(ELEVATION) + z * math.cos(ELEVATION)
        scale = FOCAL / away
        fires.append([round((SIDE + x * scale) / wide, 4), round((TOP - up * scale) / high, 4), round(size * scale / high, 4)])
    with open(os.path.join(args.out, args.place + ".json"), "w") as f:
        json.dump(fires, f)
    print("DONE", round(time.time() - t0, 1), flush=True)


main()
