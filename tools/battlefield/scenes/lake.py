"""A frozen lake in deep winter, at dusk: the armies meet on dark ice, where no one can dig in.

The ice is black and quiet, clouded with old cracks. A seam of broken plates runs between the two sides. Snow lies along the
edges, with a longship caught in the ice to the west; a sledge and a watch fire stand to the east.
"""
import math

import numpy as np

import kit
import sculpt
from field import Land, around, glowing, paint
from kit import Mat, fbm, leaf, metal, smooth, stone, wood

FIRE = (6.6, -0.5)
SHIP = (-7.35, 0.6)


def drift(x, y):
    """How deep the snow lies: 0 on bare ice, 1 in the banks at the edge."""
    d = around(x, y) + 1.7 * (fbm(x, y, 0.55, 4, 17) - 0.5)
    lee = smooth(1.5, 0.6, np.hypot((x - SHIP[0]) * 1.1, (y - SHIP[1]) * 0.42))
    clear = smooth(1.2, 0.6, np.hypot(x - FIRE[0], y - FIRE[1]))
    return np.clip(np.maximum(smooth(0.7, 2.3, d), 0.8 * lee) * (1 - 0.75 * clear), 0, 1)


def powder(x, y):
    """Snow the wind has left on the ice: streaks on the open field, and a little caught along the hollows."""
    streaks = smooth(0.6, 0.78, fbm(x * 0.35 + y * 0.2, y * 1.5 - x * 0.3, 0.8, 5, 41))
    caught = smooth(0.12, 0.0, np.abs(kit.rim(x, y) + 0.03)) * smooth(0.46, 0.7, fbm(x, y, 1.1, 4, 52))
    seam = smooth(0.3, 0.05, np.abs(y - 0.12 * (fbm(x, 0 * x, 0.9, 3, 6) - 0.5))) * smooth(0.35, 0.6, fbm(x, y, 1.2, 4, 15)) * (np.abs(x) < 7)
    return np.clip(np.maximum.reduce([0.42 * streaks, 0.2 * caught, 0.5 * seam, smooth(0.02, 0.35, drift(x, y))]), 0, 1)


def ground(x, y):
    snow = drift(x, y)
    return snow * (0.14 + 0.42 * smooth(1.0, 4.5, around(x, y)) * fbm(x, y, 0.5, 3, 5) * 1.6 + 0.05 * (fbm(x * 0.6, y * 1.6, 1.6, 4, 8) - 0.5)) - 0.04 * smooth(0.12, -0.24, kit.rim(x, y))


land = Land(ground)


def ice(name):
    """Black ice clouded with white, cracked at two depths, under wind-blown snow."""
    m = Mat(name)
    cloud, fine = m.noise(0.7, 7, 0.62, dist=0.5), m.noise(24, 5, 0.65)
    col = m.ramp(cloud, [(0.32, "#14191b"), (0.55, "#272f32"), (0.78, "#454f51")])
    deep = m.math("MULTIPLY", m.cracks(0.34, m.warp(0.6, 0.9), 0.02), 0.3)
    thin = m.math("MULTIPLY", m.cracks(1.15, m.warp(0.35, 1.6), 0.018), m.ramp(m.noise(0.6, 3), [(0.44, 0.0), (0.6, 0.36)]))
    col = m.mix(m.math("MAXIMUM", deep, thin), col, "#73868b")
    scuffed = m.math("MULTIPLY", m.ramp(m.noise(3.2, 7, 0.75), [(0.52, 0.0), (0.7, 0.4)]), 1.0)
    col = m.mix(scuffed, col, "#5f757a")
    snow = m.attr("snow")
    cover = m.math("MULTIPLY", snow, m.math("ADD", 0.55, m.math("MULTIPLY", fine, 0.9)), True)
    cover = m.ramp(cover, [(0.12, 0.0), (0.62, 1.0)])
    white = m.ramp(m.noise(1.4, 6, 0.6), [(0.3, "#4b5257"), (0.7, "#696f72")])
    col = m.mix(cover, col, white)
    h = m.math("ADD", m.math("MULTIPLY", m.math("ADD", fine, m.noise(6, 5, 0.6)), m.math("ADD", 0.12, m.math("MULTIPLY", cover, 0.5))), m.math("MULTIPLY", deep, -0.3))
    m.principled(col, m.mix(cover, 0.5, 0.9), normal=m.bump(h, 0.6, 0.04), Specular_IOR_Level=0.25)
    return m.mat


def build():
    snowy = "#62686b"
    dark, coals = Mat("dark"), glowing("coals", "#ff5a10", 0.9, 6.0)
    dark.principled("#060504", 0.95)
    iron, steel = metal("iron", "#6d6b66", "#1d1a18", 0.45, patina="#5a3820", scale=0.7), metal("steel", "#8b8d8d", "#2c2b2a", 0.36, patina="#54381f", scale=0.8)
    hull, trim = wood("hull", "#120d09", "#40301f", axis="Y", snow=snowy), wood("trim", "#1a130d", "#59442e", axis="Y", snow=snowy)
    shaft, ash = wood("shaft", "#241a12", "#5b452e", axis="Z"), wood("ash", "#241a12", "#6a5237", axis="X", snow=snowy)
    rock = stone("rock", "#14171a", "#2d3236", "#4b5154", bump=0.8, snow=snowy)
    bark = stone("bark", "#120f0c", "#2f2720", "#4a3f34", bump=1.2, scale=2.4, snow=snowy)

    kit.terrain("ice", ice("ice"), ground, (-17, 17, -6.8, 9.5), 0.034, {"snow": powder})

    # the seam between the armies: plates of ice pushed up where the lake has cracked
    m = Mat("plate")
    n = m.noise(3, 6, 0.6)
    m.principled(m.mix(m.ramp(m.up, [(0.75, 0.0), (0.95, 0.45)]), m.ramp(n, [(0.3, "#22343a"), (0.7, "#46595e")]), "#747f84"), 0.35, normal=m.bump(n, 0.4, 0.02))
    plates = kit.rocks("plate", m.mat, 8, 3, 1.0)
    for ob in plates.objects:
        ob.data.transform(kit.Matrix.Diagonal((1, 0.75, 0.24, 1)))
    k = 210
    x = np.sort(kit.rng.uniform(-6.1, 6.0, k))
    y = 0.12 * (fbm(x, 0 * x, 0.9, 3, 6) - 0.5) + kit.rng.normal(0, 0.055, k)
    size = kit.rng.uniform(0.035, 0.13, k) * (0.5 + smooth(0.3, 0.7, fbm(x, 0 * x + 3, 1.1, 3, 9)))
    kit.scatter("seam", plates, np.stack([x, y, ground(x, y) + 0.1 * size], 1), np.column_stack([kit.rng.normal(0, 0.42, (k, 2)), kit.rng.uniform(0, 6.28, k)]), size)

    # west: a longship the ice has kept
    x, y = SHIP
    land.put(sculpt.ship(hull, trim, 3.0), x, y, 1.62, yaw=-97, pitch=4, roll=-12, lift=0.02)
    # east: a sledge of furs and the watch fire
    fur = Mat("furs")
    n = fur.noise(45, 5, 0.75)
    fur.principled(fur.mix(fur.ramp(fur.noise(3, 4), [(0.4, 0.0), (0.6, 1.0)]), fur.mix(n, "#17120e", "#5c4c3a"), fur.mix(n, "#26231f", "#7d766a")), 0.95, normal=fur.bump(n, 1.0, 0.04))
    land.put(sculpt.sledge(ash, fur.mat, shaft), 8.1, 0.2, 1.5, -158, lift=0.0)
    land.put(sculpt.fire_basket(iron, coals), *FIRE, 0.78, lift=-0.02)
    land.flame(*FIRE, 0.47, 0.85)
    for x, y, pitch, roll in ((7.6, -1.75, 9, -8), (7.95, -1.6, -6, -13), (8.15, -2.0, 5, 9)):
        land.put(sculpt.spear(shaft, steel), x, y, 0.95, kit.rng.uniform(-40, 40), pitch, roll, -0.12)
    land.put(sculpt.shield(paint("green", "#26382f", "#8a8068"), iron), 7.2, -2.15, 0.9, -60, 34, 8, 0.16)

    for k, (x, y, r, tall) in enumerate(((-9.9, 4.6, 0.55, 1.6), (9.8, 4.5, 0.6, 3.4), (10.5, -3.4, 0.55, 3.4))):
        land.bole(bark, x, y, r, tall, 41 * k + 5)
    land.place_stones("boulders", kit.rocks("boulder", rock, 6, 5, 0.8), ((-9.6, 2.7, 0.45), (-6.35, 2.95, 0.26), (-9.4, -2.0, 0.42), (-6.8, -2.9, 0.28), (9.5, 0.1, 0.4), (6.4, 2.95, 0.3), (6.3, -3.0, 0.24), (9.4, -1.6, 0.34), (4.6, 4.6, 0.3), (-3.2, 4.8, 0.24)))

    # reeds and grass that stood here before the frost
    reed, grass = leaf("reed", "#453b28", "#8b7a55", patches=0.6, glow=0.3), leaf("grass", "#3d3728", "#7d7356", patches=0.5, glow=0.35)
    reeds, tall = kit.tufts("reeds", reed, 11, 0.42, 0.006, 0.11, lean=0.5), kit.tufts("dry", grass, 9, 0.17, 0.006, 0.06)
    bare = lambda x, y: (np.hypot((x - SHIP[0]) * 1.1, (y - SHIP[1]) * 0.4) > 0.8) * (np.hypot(x - FIRE[0], y - FIRE[1]) > 0.5)
    land.sow("reeds", reeds, 15000, lambda x, y: bare(x, y) * smooth(0.5, 1.3, around(x, y)) * smooth(0.56, 0.68, fbm(x, y, 0.75, 4, 77)), (0.6, 1.2))
    land.sow("tall", tall, 60000, lambda x, y: bare(x, y) * smooth(0.3, 1.2, around(x, y)) * smooth(0.52, 0.7, fbm(x, y, 0.8, 5, 31)))
    chips = kit.rocks("chip", m.mat, 5, 2)
    land.sow("chips", chips, 9000, lambda x, y: smooth(0.5, 0.75, fbm(x, y, 1.4, 5, 63)) * smooth(1.0, 0.0, around(x, y)) * smooth(0.0, 0.1, kit.rim(x, y)), (0.006, 0.026), 0.002, (-7, 7, -4.4, 4.4))

    return {
        "sun": {"azimuth": -58, "elevation": 30, "power": 2.9, "color": (1.0, 0.87, 0.74), "softness": 6},
        "sky": {"horizon": "#848c94", "zenith": "#6c7a88", "power": 0.9},
        "exposure": 0.95,
        "air": {"dust": (0.32, 0.36, 0.39), "mist": 0.3, "snow": True},
    }
