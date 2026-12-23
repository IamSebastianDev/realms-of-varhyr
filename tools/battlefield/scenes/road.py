"""The battlefield: an old road through the northern woods, in the age of migrations.

The cards are what the players look at, so the field they lie on is quiet: trodden earth and sunken paving, dark and even.
Everything with a shape of its own stays at the edges: a dragon's skull the forest has almost taken back, a rune stone with
arms left against it, one fire. A split-log track across the road divides the two armies.
"""
import numpy as np

import kit
import sculpt
from field import Land, around, glowing, paint, wild
from kit import GROUND, Mat, fbm, leaf, metal, smooth, stone, wood

FIRE = (6.55, -0.55)
SKULL = (-7.75, 0.3, 0.3)


def ground(x, y):
    d = around(x, y)
    bank = smooth(0.8, 4.0, d) * (0.25 + 0.7 * fbm(x, y, 0.4, 3, 5))
    calm = smooth(1.9, 1.1, np.hypot(x - FIRE[0], y - FIRE[1])) + smooth(2.2, 1.2, np.hypot((x - SKULL[0]) * 0.8, y - SKULL[1]))
    ruts = 0.05 * (fbm(x * 0.35, y, 1.6, 4, 23) - 0.5)
    return GROUND + bank * (1 - 0.8 * np.clip(calm, 0, 1)) + ruts + 0.035 * (fbm(x, y, 2.6, 4, 2) - 0.5) - kit.DEPTH * kit.hollow(x, y)


def road(name):
    """Trodden earth, damp in the low places, with moss where nobody walks."""
    m = Mat(name)
    n, f = m.noise(1.1, 7, 0.62), m.noise(30, 6, 0.7)
    earth = m.mix(0.5, m.ramp(n, [(0.3, "#2c241a"), (0.52, "#463a28"), (0.74, "#5b4c35")]), m.ramp(f, [(0.3, 0.32), (0.7, 0.72)]), "OVERLAY")
    damp = m.ramp(m.noise(0.55, 5, 0.6), [(0.4, 0.75), (0.62, 0.0)])
    col = m.mix(damp, earth, "#2a2219")
    moss = m.math("MULTIPLY", m.ramp(m.noise(0.9, 6, 0.65), [(0.5, 0.0), (0.7, 0.85)]), m.ramp(f, [(0.3, 0.4), (0.6, 1.0)]))
    col = m.mix(moss, col, m.mix(m.noise(38, 3), "#4a5228", "#232a14"))
    col = m.mix(m.ramp(m.ao(0.2), [(0.4, 0.7), (0.9, 0.0)]), col, "#120e0a")
    h = m.math("ADD", m.math("MULTIPLY", f, 0.55), m.math("MULTIPLY", m.noise(7, 6, 0.65), 0.6))
    m.principled(col, m.mix(damp, 0.95, 0.7), normal=m.bump(h, 0.8, 0.05), Specular_IOR_Level=0.35)
    return m.mat


def paved(x, y):
    """Where the old paving still shows."""
    return smooth(0.36, 0.54, fbm(x, y, 0.42, 4, 29) + 0.16 * (fbm(x, y, 2.0, 3, 8) - 0.5)) * (1 - 0.9 * wild(x, y))


land = Land(ground)


def build():
    slate = stone("slate", "#1e201e", "#3e413c", "#605f54", moss="#3f4a20", moss_amount=0.6, bump=0.6)
    bone = stone("bone", "#2b251b", "#70644c", "#9a8c6e", moss="#3f4a22", moss_amount=0.5, bump=0.4, crack=0.8)
    horn = stone("horn", "#14110d", "#2c251e", "#4a4034", moss="#36401e", moss_amount=0.4, bump=0.4)
    bark = stone("bark", "#1b150f", "#43372a", "#67573f", moss="#434a26", moss_amount=0.5, bump=1.2, scale=2.4)
    iron, steel = metal("iron", "#6d6b66", "#1d1a18", 0.45, patina="#5a3820", scale=0.7), metal("steel", "#8b8d8d", "#2c2b2a", 0.36, patina="#54381f", scale=0.8)
    dark, carved = Mat("dark"), Mat("carved")
    dark.principled("#060504", 0.95)
    carved.principled("#2c1712", 0.95)
    shaft, logs = wood("shaft", "#241a12", "#5b452e", axis="Z"), wood("logs", "#1f1811", "#5e4e3a", axis="X")
    coals = glowing("coals", "#ff5a10", 1.3, 6.0)

    kit.terrain("ground", road("road"), ground, bounds=(-17, 17, -6.8, 9.5), step=0.034)

    # what is left of the paving: worn stones, sunk to their crowns
    gap = 0.235
    gx, gy = np.meshgrid(np.arange(-8.5, 8.5, gap), np.arange(-5.2, 5.2, gap * 0.87))
    gx = gx + (np.arange(gy.shape[0]) % 2)[:, None] * gap / 2
    x, y = gx.ravel() + kit.rng.normal(0, 0.026, gx.size), gy.ravel() + kit.rng.normal(0, 0.026, gx.size)
    edge = kit.rim(x, y)  # the hollows were worn into it by all who lay there before
    keep = kit.rng.random(len(x)) < paved(x, y) * np.where(edge < -0.02, 0.4, smooth(0.0, 0.07, edge))
    x, y = x[keep], y[keep]
    size = kit.rng.uniform(0.125, 0.185, len(x))
    cobble = kit.rocks("cobble", stone("paving", "#25231e", "#4a463b", "#6b6453", moss="#434a26", moss_amount=0.42, bump=1.0, scale=1.6), 8, 4, 0.75)
    for ob in cobble.objects:
        ob.data.transform(kit.Matrix.Diagonal((1, 1, 0.5, 1)))
    kit.scatter("paving", cobble, np.stack([x, y, ground(x, y) - 0.17 * size + kit.rng.normal(0, 0.006, len(x))], 1), np.column_stack([kit.rng.normal(0, 0.05, (len(x), 2)), kit.rng.uniform(0, 6.28, len(x))]), size)

    # the split-log track between the armies
    x = -5.9
    while x < 5.7:
        long = kit.rng.uniform(1.2, 2.3)
        y, slant, r = kit.rng.normal(0, 0.03), kit.rng.normal(0, 0.02), kit.rng.uniform(0.11, 0.135)
        t = np.linspace(0, 1, 9)
        xs, ys = x + long * t, y + slant * long * (t - 0.5) + kit.rng.normal(0, 0.006, 9)
        kit.tube("log", np.column_stack([xs, ys, ground(xs, ys) - 0.68 * r]), np.full(9, r) * (1 + kit.rng.normal(0, 0.05, 9)), logs, seg=11)
        x += long + kit.rng.uniform(0.02, 0.14)

    # west: the skull of a dragon, sunk into the ground
    sculpt.place(sculpt.skull(bone, horn, dark.mat), SKULL, 1.0, yaw=-10, pitch=-3, roll=7)
    # east: a rune stone, the arms of the dead, and the watch fire
    land.put(sculpt.menhir(slate, carved.mat, ("t", "i", "w", "a"), 1.45, 0.3, 2), 7.55, -1.35, 1.1, -16, -6, 0, -0.08)
    land.put(sculpt.shield(paint("blue", "#22303b", "#8a8068"), iron), 7.1, -1.72, 0.95, -72, 46, 6, 0.25)
    land.put(sculpt.shield(paint("red", "#4a1b17", "#8a8068"), iron), 7.95, 0.5, 0.86, 30, 9, -8, 0.05)
    land.put(sculpt.sword(steel, iron, dark.mat, logs, 2.2), 7.35, 0.75, 0.85, yaw=74, pitch=-6, roll=9, lift=1.3)
    for x, y, pitch, roll in ((8.1, -1.0, 10, -9), (8.3, -1.5, -8, -15), (-6.6, -1.75, 8, 12)):
        land.put(sculpt.spear(shaft, steel), x, y, 0.95, kit.rng.uniform(-40, 40), pitch, roll, -0.12)
    land.put(sculpt.axe(shaft, steel), -6.1, -1.25, 0.8, 30, 20, 6, 0.06)
    land.put(sculpt.fire_basket(iron, coals), *FIRE, 0.78, lift=-0.02)
    land.flame(*FIRE, 0.47, 0.85)

    # the forest closes in: boles, and roots that reach for the road
    for k, (x, y, r, tall) in enumerate(((-9.3, 4.5, 0.62, 1.5), (9.5, 4.3, 0.7, 3.6), (-10.6, -2.6, 0.6, 1.8), (10.4, -3.2, 0.6, 3.6))):
        land.bole(bark, x, y, r, tall, 31 * k + 3)
    for k, (x, y, a, long, r) in enumerate((
        (-10.4, 2.6, -10, 5.0, 0.2), (-10.6, -1.5, -8, 5.6, 0.2), (-9.4, -4.4, 24, 5.4, 0.21), (-6.4, -6.2, 48, 4.4, 0.18), (-1.6, -6.4, 96, 3.0, 0.15),
        (3.4, -6.4, 104, 3.6, 0.17), (7.4, -5.8, 138, 4.6, 0.2), (10.4, -3.6, 160, 4.8, 0.2), (10.6, -0.6, 176, 3.4, 0.17), (10.6, 2.6, 186, 4.0, 0.18),
        (8.4, 5.6, 206, 4.4, 0.18), (3.6, 6.4, -108, 3.0, 0.15), (-1.4, 6.4, -76, 2.8, 0.14), (-8.6, 5.4, -28, 4.6, 0.19),
    )):
        land.root(bark, x, y, a, long, r, 101 + 13 * k)

    boulders, stones = kit.rocks("boulder", slate, 6, 5, 0.8), kit.rocks("stone", slate, 6, 4)
    at = ((-8.6, 1.9, 0.42), (-6.8, 2.75, 0.24), (-7.4, -2.6, 0.3), (-9.2, -0.9, 0.36), (8.7, 0.3, 0.4), (6.5, 2.7, 0.27), (6.6, -2.9, 0.3), (8.9, -1.9, 0.26), (5.0, 4.4, 0.3), (1.6, 4.7, 0.2))
    land.place_stones("boulders", boulders, at)
    bare = lambda x, y: (np.hypot((x - SKULL[0]) * 0.75, y - SKULL[1]) > 0.75) * (np.hypot(x - FIRE[0], y - FIRE[1]) > 0.35)
    land.sow("grit", stones, 60000, lambda x, y: bare(x, y) * (1 - 0.6 * wild(x, y)) * smooth(0.36, 0.7, fbm(x, y, 1.7, 5, 63)), (0.006, 0.02), 0.002, (-8, 8, -5, 5))
    land.sow("rubble", stones, 8000, lambda x, y: bare(x, y) * (0.12 + 0.6 * wild(x, y)) * smooth(0.0, 0.2, kit.rim(x, y)) * smooth(0.42, 0.66, fbm(x, y, 1.0, 4, 3)), (0.015, 0.07), 0.01)

    fern, grass, moss = leaf("fern", "#333d25", "#697350", patches=0.6, glow=0.35), leaf("grass", "#4a4530", "#8a7f5c", patches=0.5, glow=0.4), leaf("mossy", "#3a4028", "#676b48", patches=0.5, glow=0.35)
    ferns, tall, low = kit.tufts("ferns", fern, 18, 0.24, 0.013, 0.07, lean=0.95), kit.tufts("dry", grass, 9, 0.17, 0.006, 0.06), kit.tufts("low", moss, 8, 0.07, 0.007)
    land.sow("turf", low, 650000, lambda x, y: bare(x, y) * wild(x, y) * smooth(0.38, 0.62, fbm(x, y, 0.8, 5, 31)))
    land.sow("tall", tall, 170000, lambda x, y: bare(x, y) * wild(x, y) * smooth(0.5, 0.72, fbm(x, y, 0.8, 5, 31)))
    land.sow("bracken", ferns, 9500, lambda x, y: bare(x, y) * smooth(1.3, 2.8, around(x, y)) * smooth(0.44, 0.6, fbm(x, y, 0.6, 4, 77)), (0.6, 1.3))
    land.sow("weeds", low, 130000, lambda x, y: bare(x, y) * (1 - wild(x, y)) * smooth(0.56, 0.68, fbm(x, y, 0.9, 5, 57)) * smooth(-0.02, 0.06, kit.rim(x, y)), (0.35, 0.8), bounds=(-7, 7, -4.4, 4.4))
    land.strew("litter", leaf("litter", "#3a2716", "#85602f", glow=0.15, sway=0.0), 24000, lambda x, y: (0.16 + 0.6 * wild(x, y)) * smooth(0.36, 0.6, fbm(x, y, 0.9, 4, 12)), 0.042)

    return {
        "sun": {"azimuth": -58, "elevation": 33, "power": 4.2, "color": (1.0, 0.87, 0.72), "softness": 5},
        "sky": {"horizon": "#7c8288", "zenith": "#6c8194", "power": 0.95},
        "exposure": 0.95,
        "air": {"dust": (0.2, 0.165, 0.12), "mist": 0.24},
    }
