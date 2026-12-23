"""A black shore at low tide: the armies meet on wet sand the sea has only just left.

Dark sand with the ripples of the tide still in it, a line of weed and driftwood between the two sides. A sea serpent's
bones lie to the west; to the east a boat drawn up for the night, an anchor, and a fire of driftwood.
"""
import math

import numpy as np

import kit
import sculpt
from field import Land, around, glowing, wild
from kit import Mat, fbm, leaf, metal, smooth, stone, wood

FIRE = (6.55, -0.5)


def spine_at(t):
    """The serpent's back, from the sand at the top to the sand at the bottom."""
    return np.stack([-7.0 - 1.0 * np.sin(t * 3.6 - 0.4) - 0.1 * t, 3.5 - 5.6 * t], -1)


def bones(x, y):
    P = spine_at(np.linspace(0, 1, 24))
    return np.min(np.hypot(np.asarray(x, float)[..., None] - P[:, 0], np.asarray(y, float)[..., None] - P[:, 1]), -1)


def ground(x, y):
    d = around(x, y)
    bank = smooth(1.0, 4.5, d) * (0.2 + 0.55 * fbm(x, y, 0.4, 3, 5))
    bank = bank + 0.16 * smooth(1.1, 0.2, bones(x, y))
    bend = 2.6 * fbm(x, y, 0.35, 3, 12) + 0.5 * fbm(x, y, 1.6, 3, 14)
    ripples = np.sin((y * 1.0 + 0.22 * x + bend) * 2 * math.pi / 0.21)
    strong = (0.3 + 0.7 * smooth(0.35, 0.62, fbm(x, y, 0.5, 3, 44))) * (1 - 0.5 * kit.hollow(x, y))
    return bank + 0.01 * ripples * strong + 0.025 * (fbm(x, y, 1.7, 4, 2) - 0.5) - 0.05 * smooth(0.12, -0.24, kit.rim(x, y))


land = Land(ground)


def sand(name):
    """Black sand, darker and shining where it is wet, with a grain of pale shell."""
    m = Mat(name)
    n, f = m.noise(0.9, 6, 0.6), m.noise(42, 6, 0.8)
    col = m.ramp(n, [(0.3, "#1f2020"), (0.52, "#343330"), (0.76, "#4d4942")])
    col = m.mix(0.55, col, m.ramp(f, [(0.3, 0.2), (0.7, 0.8)]), "OVERLAY")
    col = m.mix(m.ramp(m.noise(150, 2, 0.5), [(0.66, 0.0), (0.74, 0.6)]), col, "#8d897c")
    wet = m.ramp(m.noise(0.5, 5, 0.6), [(0.42, 0.85), (0.6, 0.0)])
    col = m.mix(wet, col, "#1a1d1d")
    col = m.mix(m.ramp(m.ao(0.2), [(0.4, 0.7), (0.9, 0.0)]), col, "#0b0c0d")
    m.principled(col, m.mix(wet, 0.95, 0.6), normal=m.bump(m.math("ADD", m.math("MULTIPLY", f, 0.9), m.noise(9, 5, 0.6)), 0.8, 0.035), Specular_IOR_Level=0.35)
    return m.mat


def weed(name, mat, n, density, bounds, length=(0.25, 0.7), width=0.014):
    """Ribbons of kelp, washed up and lying flat."""
    X, Y = kit.sample(n, density, bounds)
    V, F, base = [], [], 0
    for x, y in zip(X, Y):
        long, a = kit.rng.uniform(*length), kit.rng.uniform(-0.7, 0.7) + math.pi * kit.rng.integers(0, 2)
        k = 9
        t, w = np.linspace(0, 1, k), width * kit.rng.uniform(0.6, 1.8)
        way = a + np.cumsum(kit.rng.normal(0, 0.35, k))
        P = np.stack([x + np.cumsum(np.cos(way)) * long / k, y + np.cumsum(np.sin(way)) * long / k], 1)
        side = np.stack([-np.sin(way), np.cos(way)], 1) * (w * np.sin(np.clip(t * 2.8 + 0.25, 0, math.pi)))[:, None]
        z = ground(P[:, 0], P[:, 1]) + 0.012 + 0.014 * kit.rng.random(k)
        V += [np.column_stack([P - side, z]), np.column_stack([P + side, z + kit.rng.normal(0, 0.006, k)])]
        F.append(np.array([[base + i, base + i + 1, base + k + i + 1, base + k + i] for i in range(k - 1)]))
        base += 2 * k
    return kit.mesh(name, np.concatenate(V), np.concatenate(F), mat, None, True)


def driftwood(mat, x, y, long, r, a, seed, lift=0.3):
    """A bleached branch, bent and tapering."""
    own = np.random.default_rng(seed)
    t = np.linspace(0, 1, 16)
    way = math.radians(a) + np.cumsum(own.normal(0, 0.09, 16))
    P = np.stack([x + np.cumsum(np.cos(way)) * long / 16, y + np.cumsum(np.sin(way)) * long / 16], 1)
    radii = r * (1 - 0.7 * t) * (1 + own.normal(0, 0.06, 16))
    kit.tube("driftwood", np.column_stack([P, ground(P[:, 0], P[:, 1]) + radii * lift + 0.05 * r * np.sin(t * 5)]), radii, mat, seg=10)
    for k in (5, 9):
        b = way[k] + own.choice([-1, 1]) * own.uniform(0.5, 1.0)
        q = np.linspace(0, 1, 6)
        kit.tube("twig", np.stack([P[k, 0] + np.cos(b) * q * long * 0.24, P[k, 1] + np.sin(b) * q * long * 0.24, float(ground(*P[k])) + radii[k] * 0.5 + 0.1 * q], 1), radii[k] * 0.55 * (1 - 0.8 * q), mat, seg=7)


def build():
    ember = glowing("ember", "#ff4a0c", 1.1, 4.0)
    slate = stone("slate", "#15171a", "#2c3032", "#4a4e4e", bump=0.6, wet=0.4)
    m = Mat("pebble")
    tone = m.ramp(m.random, [(0.0, "#141617"), (0.45, "#2b2d2c"), (0.75, "#42403a"), (0.93, "#4d4136"), (1.0, "#625f56")])
    pebble = m.principled(m.mix(0.4, tone, m.ramp(m.noise(18, 5, 0.7), [(0.3, 0.25), (0.7, 0.75)]), "OVERLAY"), 0.6, normal=m.bump(m.noise(30, 4), 0.25, 0.01), Specular_IOR_Level=0.4) and m.mat
    bone = stone("bone", "#2a271f", "#7a715c", "#a59b80", bump=0.4, crack=0.8)
    iron, rust = metal("iron", "#5f5d59", "#1a1817", 0.45, patina="#4a2f1c", scale=0.7), metal("rust", "#4d3a2c", "#1c1410", 0.6, patina="#5e3a20", scale=0.8)
    grey, char = wood("grey", "#2b2722", "#7d7464", axis="X"), stone("char", "#070605", "#17120f", "#2b231d", bump=1.0)
    hull, trim, hemp = wood("hull", "#15110d", "#453a2d", axis="Y"), wood("trim", "#1c1712", "#5d4f3e", axis="Y"), wood("hemp", "#2e271b", "#75664a", axis="X", scale=4)

    kit.terrain("sand", sand("sand"), ground, (-17, 17, -6.8, 9.5), 0.026)

    # west: what is left of a sea serpent
    t = np.linspace(0, 1, 30)
    P = spine_at(t)
    size = 0.19 * (0.75 + 0.5 * np.sin(t * math.pi))
    reach = 1.05 * np.sin(np.clip(t * 1.05, 0, 1) * math.pi) ** 0.6 * (np.arange(30) % 2 == 0) * (t > 0.08) * (t < 0.9)
    sculpt.spine(np.column_stack([P, ground(P[:, 0], P[:, 1]) + 0.02]), size, bone, reach)

    # east: a boat drawn up on the sand, an anchor, a fire of driftwood
    boat = [*sculpt.ship(hull, trim, 3.0, stem=False), kit.tube("oar", [(-0.9, 0.1, 0.27), (1.0, -0.05, 0.3)], 0.016, grey), kit.tube("oar", [(-1.0, -0.12, 0.27), (0.85, 0.08, 0.3)], 0.016, grey)]
    boat += [kit.blocks("blade", [(x, y, 0.26, 0.34, 0.09, 0.014, a)], grey, 0.004) for x, y, a in ((-1.05, 0.11, -0.08), (-1.15, -0.13, 0.1))]
    land.put(boat, 8.35, 0.3, 1.25, yaw=66, pitch=2, roll=-14, lift=0.1)
    land.put(sculpt.anchor(rust, grey), 6.95, -1.8, 0.95, -28, lift=0.0)
    land.put(sculpt.rope(hemp), 7.95, -1.6, 1.1)
    land.put(sculpt.barrel(wood("staves", "#1f1a14", "#5a4c39", axis="Z"), rust), 7.4, -2.85, 0.95)
    x, y = FIRE
    z = land.height(x, y)
    for a, r, tilt in ((0.4, 0.05, 0.05), (1.5, 0.06, 0.08), (2.6, 0.05, 0.12), (3.4, 0.04, 0.15)):
        c = np.array([math.cos(a), math.sin(a), 0])
        kit.tube("log", [np.array([x, y, z + 0.03 + tilt]) + c * q for q in (-0.36, -0.05, 0.36)], [r, r * 1.08, r * 0.9], char, seg=10)
    kit.scatter("embers", kit.rocks("coal", ember, 4, 2), [(x + kit.rng.normal(0, 0.11), y + kit.rng.normal(0, 0.1), z + 0.04 + kit.rng.uniform(0, 0.04)) for _ in range(34)], scale=kit.rng.uniform(0.015, 0.036, 34))
    kit.scatter("ring", kit.rocks("kerb", slate, 6, 4, 0.8), [(x + 0.5 * math.cos(a), y + 0.46 * math.sin(a), z + 0.02) for a in np.arange(9) * 2 * math.pi / 9], scale=kit.rng.uniform(0.09, 0.13, 9))
    land.flame(x, y, 0.12, 0.8, 17)

    # what the tide has left between the armies, and along the edges
    kelp = leaf("kelp", "#12110b", "#33301b", rough=0.4, glow=0.1, patches=1.2, sway=0.0)
    line = lambda x: 0.16 * (fbm(x, 0 * x, 0.5, 3, 6) - 0.5)
    weed("wrack", kelp, 5200, lambda x, y: smooth(0.13, 0.0, np.abs(y - line(x))) * (0.1 + 0.9 * smooth(0.42, 0.62, fbm(x, y, 1.1, 3, 8))), (-6.2, 6.0, -0.3, 0.3), (0.15, 0.45), 0.011)
    weed("weed", kelp, 3000, lambda x, y: (wild(x, y) * smooth(0.52, 0.7, fbm(x, y, 0.8, 4, 27))) * (bones(x, y) > 0.3) * (np.hypot(x - FIRE[0], y - FIRE[1]) > 0.7), (-11, 11, -5.5, 6.5))
    for k in range(11):
        x = -5.6 + 1.08 * k + kit.rng.normal(0, 0.2)
        driftwood(grey, x, float(line(np.array(x))) + kit.rng.normal(0, 0.03), kit.rng.uniform(0.45, 1.0), kit.rng.uniform(0.02, 0.034), kit.rng.normal(0, 9), 60 + k)
    for k, (x, y, long, r, a) in enumerate(((-6.4, 4.3, 2.2, 0.11, 12), (5.6, 3.3, 1.7, 0.08, 24), (-9.6, -1.9, 1.8, 0.09, -20), (5.9, -3.2, 1.5, 0.07, -14), (2.6, 5.0, 1.9, 0.09, 6))):
        driftwood(grey, x, y, long, r, a, 90 + k, 0.5)

    # shingle
    smoothed = kit.rocks("pebble", pebble, 8, 4, 0.1)
    for ob in smoothed.objects:
        ob.data.transform(kit.Matrix.Diagonal((1, 0.85, 0.62, 1)))
    clear = lambda x, y: (np.hypot(x - FIRE[0], y - FIRE[1]) > 0.62) * smooth(0.03, 0.12, kit.rim(x, y))
    land.sow("shingle", smoothed, 60000, lambda x, y: clear(x, y) * wild(x, y) * smooth(0.48, 0.64, fbm(x, y, 0.7, 5, 31)), (0.012, 0.085), 0.012)
    land.sow("pebbles", smoothed, 26000, lambda x, y: clear(x, y) * (1 - 0.7 * wild(x, y)) * smooth(0.5, 0.68, fbm(x, y, 0.8, 5, 57)), (0.018, 0.075), 0.012, (-8, 8, -4.6, 4.6))
    land.sow("strays", smoothed, 900, lambda x, y: 0.35 + 0 * x, (0.015, 0.05), 0.01, (-8, 8, -4.6, 4.6))
    shell = Mat("shell")
    shell.principled(shell.ramp(shell.random, [(0, "#8a8171"), (1, "#5f5a55")]), 0.5)
    land.sow("shells", kit.rocks("shell", shell.mat, 4, 2), 1500, lambda x, y: 0.12 + 0.5 * smooth(0.25, 0.0, np.abs(y)), (0.008, 0.02), 0.002, (-8, 8, -4.6, 4.6))
    land.place_stones("boulders", kit.rocks("boulder", slate, 6, 5, 0.8), ((-9.7, 1.4, 0.45), (-6.2, 2.85, 0.3), (-9.5, -0.7, 0.5), (-6.1, -2.0, 0.22), (9.7, -0.4, 0.45), (6.2, 3.0, 0.24), (9.6, 3.6, 0.7), (9.6, -3.4, 0.6), (-9.6, 4.6, 0.7), (-9.4, -3.8, 0.6), (5.4, 5.0, 0.4)))

    return {
        "sun": {"azimuth": -58, "elevation": 28, "power": 5.4, "color": (1.0, 0.9, 0.79), "softness": 5},
        "sky": {"horizon": "#7e858b", "zenith": "#6c7c8b", "power": 0.95},
        "exposure": 1.0,
        "air": {"dust": (0.14, 0.135, 0.125), "mist": 0.34},
    }
