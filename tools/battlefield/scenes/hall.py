"""A king's hall in the evening: the armies meet on its floor, on planks worn hollow by generations of feet.

Dark oak, straw swept to the walls, a carved beam between the two sides. A bearskin and a chest lie to the west, the hearth
burns to the east, and the only daylight falls through the smoke hole, on the middle of the floor.
"""
import math

import numpy as np

import kit
import sculpt
from field import Land, around, glowing, paint, wild
from kit import Mat, fbm, leaf, metal, smooth, stone, wood

FIRE = (6.9, -0.35)
BEAR = (-7.7, 0.35)


def floor(x, y):
    return 0.02 * (fbm(x, y, 0.8, 3, 4) - 0.5) - kit.DEPTH * kit.hollow(x, y)


land = Land(floor)


def oak(name, dark, mid, light):
    """Old boards: grain along Y and a tone of their own, worn pale where people walk and black in the seams."""
    m = Mat(name)
    tint = m.attr("tint")
    turn = m.node("ShaderNodeMapping")
    m.put(turn.inputs[0], m.pos)
    turn.inputs["Scale"].default_value = (7, 0.5, 7)
    shift = m.node("ShaderNodeCombineXYZ", None, X=m.math("MULTIPLY", tint, 57.0), Y=m.math("MULTIPLY", tint, 91.0))
    at = m.node("ShaderNodeVectorMath", {"operation": "ADD"})
    m.put(at.inputs[0], turn.outputs[0])
    m.put(at.inputs[1], shift.outputs[0])
    grain, fine = m.noise(1.3, 6, 0.6, at.outputs[0], 1.6), m.noise(5.5, 6, 0.7, at.outputs[0], 0.6)
    col = m.ramp(grain, [(0.3, dark), (0.52, mid), (0.76, light)])
    col = m.mix(0.5, col, m.ramp(fine, [(0.32, 0.25), (0.66, 0.72)]), "OVERLAY")
    col = m.mix(1.0, col, m.ramp(tint, [(0, 0.8), (1, 1.1)]), "MULTIPLY")
    stain = m.ramp(m.noise(0.8, 6, 0.65), [(0.42, 0.0), (0.68, 0.7)])
    col = m.mix(stain, col, "#17100a")
    worn = m.attr("worn")
    col = m.mix(m.math("MULTIPLY", worn, m.ramp(m.noise(1.7, 5, 0.65), [(0.35, 0.0), (0.7, 0.3)])), col, "#5f4a31")  # polished by use
    col = m.mix(m.ramp(m.ao(0.09), [(0.4, 0.9), (0.95, 0.0)]), col, "#080503")
    h = m.math("ADD", m.math("MULTIPLY", grain, 0.5), m.math("MULTIPLY", fine, 0.5))
    m.principled(col, m.mix(stain, 0.62, 0.8), normal=m.bump(h, 0.55, 0.02), Specular_IOR_Level=0.35)
    return m.mat


def boards(name, mat, across=(-15, 15), spans=((0.19, 9.0), (-6.8, -0.19))):
    """Planks away from the player, following the hollows, with rounded edges and open seams."""
    V, F, T, W, nails, base = [], [], [], [], [], 0
    x = across[0]
    edge = np.array([0, 0.004, 0.014])
    while x < across[1]:
        w = kit.rng.uniform(0.4, 0.68)
        u = np.concatenate([edge, np.linspace(0.05, w - 0.05, 7), w - edge[::-1]]) + x
        drop = np.concatenate([[-0.06, -0.007, 0], np.zeros(7), [0, -0.007, -0.06]])
        for a, b in spans:
            y = a
            first = True
            while y < b - 0.05:
                end = min(b, y + (kit.rng.uniform(1.0, 3.6) if first else kit.rng.uniform(2.4, 4.2)))
                if b - end < 0.9:
                    end = b
                first = False
                n = max(4, int((end - y) / 0.055))
                v = np.linspace(y + 0.006, end - 0.006, n)
                X, Y = np.meshgrid(u, v)
                fall = np.zeros((n, 1))
                fall[[0, -1]] = -0.05
                tip, cup = kit.rng.normal(0, 0.004), kit.rng.uniform(-0.004, 0.006)
                k = (X - x) / w - 0.5
                Z = floor(X, Y) + drop + fall + tip * k * 2 + cup * (k**2 * 4 - 1) + kit.rng.normal(0, 0.003)
                m = len(u)
                V.append(np.stack([X, Y, Z], -1).reshape(-1, 3))
                i = (np.arange(n - 1)[:, None] * m + np.arange(m - 1)[None]).ravel() + base
                F.append(np.stack([i, i + 1, i + m + 1, i + m], 1))
                T.append(np.full(n * m, kit.rng.random()))
                W.append(smooth(0.05, -0.12, kit.rim(X, Y)).ravel())
                nails += [(x + w * q, e, float(floor(x + w * q, e))) for q in (0.24, 0.76) for e in (y + 0.07, end - 0.07)]
                base += n * m
                y = end
        x += w + kit.rng.uniform(0.0, 0.007)
    kit.mesh(name, np.concatenate(V), np.concatenate(F), mat, None, True, {"tint": np.concatenate(T), "worn": np.concatenate(W)})
    return np.array(nails)


def braid(mat, x0, x1, y, z, half=0.085, pitch=0.62, r=0.021):
    """Three strands plaited along a beam."""
    x = np.arange(x0, x1, 0.02)
    for k in range(3):
        a = (x / pitch + k / 3) * 2 * math.pi
        kit.tube("strand", np.stack([x, y + half * np.sin(a), z + 0.012 * np.cos(2 * a)], 1), r, mat, seg=8)


def pillar(mat, trim, x, y, r=0.34, tall=4.2):
    """A carved post: a serpent winds up it."""
    z = np.linspace(-0.1, tall, 30)
    kit.tube("post", np.column_stack([np.full(30, x), np.full(30, y), z]), r * (1 + 0.35 * np.exp(-((z / 0.22) ** 2))), mat, seg=20)
    for s in (1, -1):
        a = np.linspace(0, 11, 200)
        kit.tube("serpent", np.stack([x + (r + 0.01) * np.cos(s * a), y + (r + 0.01) * np.sin(s * a), 0.35 + a * 0.34], 1), 0.05 + 0.012 * np.sin(a * 6), trim, seg=9)


def pelt(x, y):
    """A bearskin spread on the floor: below 0 on it."""
    p = np.stack([np.asarray(x, float) - BEAR[0], np.asarray(y, float) - BEAR[1]], -1)
    c, s = math.cos(0.5), math.sin(0.5)
    p = np.stack([c * p[..., 0] + s * p[..., 1], -s * p[..., 0] + c * p[..., 1], np.zeros(p.shape[:-1])], -1)
    d = sculpt.cap(p, (-0.75, 0, 0), (0.7, 0, 0), 0.72, 0.62)
    for a, b, r in (((0.6, 0.35, 0), (1.15, 1.05, 0), 0.24), ((0.6, -0.35, 0), (1.15, -1.05, 0), 0.24), ((-0.8, 0.4, 0), (-1.35, 1.05, 0), 0.27), ((-0.8, -0.4, 0), (-1.35, -1.05, 0), 0.27), ((0.7, 0, 0), (1.55, 0, 0), 0.3)):
        d = sculpt.smin(d, sculpt.cap(p, a, b, r, r * 0.7), 0.25)
    return d + 0.12 * (fbm(x, y, 3.0, 3, 9) - 0.5)


def build():
    dark, ember = Mat("dark"), glowing("ember", "#ff4a0c", 1.1, 4.0)
    dark.principled("#050403", 0.95)
    iron, brass = metal("iron", "#5f5d59", "#1a1817", 0.45, patina="#4a2f1c", scale=0.7), metal("brass", "#8a6a34", "#2c2010", 0.35, patina="#3a2c18")
    timber, trim = wood("timber", "#140d08", "#46321f", axis="Z"), wood("trim", "#1a110a", "#59412a", axis="Z")
    beam, carving = wood("beam", "#1a120b", "#4c3723", axis="X"), wood("carving", "#241810", "#654a2f", axis="X")
    slate, char = stone("hearth", "#1d1b19", "#3a3632", "#57514a", bump=0.8), stone("char", "#070605", "#17120f", "#2b231d", bump=1.0)

    under = Mat("under")
    under.principled("#070504", 1.0)
    kit.terrain("under", under.mat, lambda x, y: 0 * x - 0.16, (-17, 17, -7, 9.5), 1.0)
    nails = boards("floor", oak("oak", "#1d140c", "#3c2b1b", "#5a432b"))
    kit.scatter("nails", kit.rocks("nail", iron, 3, 2), nails, scale=0.016)

    # the beam between the armies
    kit.blocks("beam", [(x, 0, -0.17, 3.66, 0.3, 0.2) for x in np.arange(-13, 13, 3.68)], beam, 0.02)
    braid(carving, -5.7, 5.7, 0, 0.03)

    # west: a bearskin, a chest on it, a horn left by the last guest
    fur = leaf("fur", "#17110d", "#5a4632", patches=1.1, glow=0.12, sway=0.0)
    hair = kit.tufts("hair", fur, 12, 0.15, 0.006, 0.07, lean=1.5)
    skin = Land(lambda x, y: floor(x, y) + 0.05 * smooth(0.05, -0.3, pelt(x, y)))
    skin.sow("pelt", hair, 60000, lambda x, y: smooth(0.03, -0.05, pelt(x, y)), (0.7, 1.25), 0.0, (-10.5, -5, -2.4, 3.2))
    land.put(sculpt.chest(wood("chest", "#1a110a", "#54391f", axis="X"), iron), -8.5, 1.25, 1.1, 20, lift=0.03)
    land.put(sculpt.drinking_horn(stone("horn", "#17120d", "#4b3b29", "#7d6a4c", bump=0.2, scale=1.5), brass), -6.45, -1.35, 0.95, 200)
    land.put(sculpt.shield(paint("ochre", "#5c431d", "#241d17", 9.0, 3.0), iron), -7.75, -1.45, 0.95, 40, 12, -14, 0.1)

    # east: the hearth
    x, y = FIRE
    for k in range(13):
        a = k / 13 * 2 * math.pi + kit.rng.normal(0, 0.05)
        kit.scatter(f"kerb{k}", kit.source_of("kerb", lambda: kit.rocks("kerb", slate, 6, 4, 0.8)), [(x + 0.98 * math.cos(a), y + 0.88 * math.sin(a), 0.05)], scale=kit.rng.uniform(0.17, 0.23))
    ash = stone("ash", "#1b1917", "#35312d", "#4d4843", bump=0.5, scale=3)
    kit.lathe("ash", [(0, 0.1), (0.4, 0.09), (0.75, 0.05), (0.95, 0.0)], ash, (x, y, 0), 40)
    for a, r, tilt in ((0.4, 0.075, 0.05), (1.5, 0.085, 0.09), (2.6, 0.07, 0.13), (3.3, 0.05, 0.16)):
        c = np.array([math.cos(a), math.sin(a), 0])
        kit.tube("log", [np.array([x, y, 0.13 + tilt]) + c * q for q in (-0.52, -0.1, 0.5)], [r, r * 1.08, r * 0.9], char, seg=12)
    kit.scatter("embers", kit.rocks("coal", ember, 4, 2), [(x + kit.rng.normal(0, 0.17), y + kit.rng.normal(0, 0.15), 0.12 + kit.rng.uniform(0, 0.05)) for _ in range(46)], scale=kit.rng.uniform(0.018, 0.045, 46))
    land.flame(x, y, 0.2, 1.0, 20)
    land.put(sculpt.cauldron(iron), 8.5, 0.5, 1.15, 30)
    land.put(sculpt.barrel(wood("staves", "#1c130b", "#54402a", axis="Z"), iron), 8.9, -1.5, 1.1)
    land.put(sculpt.barrel(wood("staves2", "#1c130b", "#4a3520", axis="Z"), iron), 9.35, -0.7, 1.0)
    land.put(sculpt.axe(wood("haft", "#241a12", "#5b452e", axis="Z"), iron), 7.5, -2.35, 0.95, 60, 62, 8, 0.12)

    for x, y in ((-9.6, 4.3), (9.7, 4.3), (-10.4, -3.6), (10.4, -3.6)):
        pillar(timber, trim, x, y)
    for x, long, a in ((-5.9, 3.0, 0.05), (4.9, 3.4, -0.04)):  # benches along the far wall
        kit.blocks("bench", [(x, 4.75, 0.36, long, 0.42, 0.08, a)] + [(x + s * long * 0.4, 4.75 + s * long * 0.4 * a, 0, 0.12, 0.36, 0.36, a) for s in (-1, 1)], beam, 0.02)

    straw = leaf("straw", "#3b2d17", "#8d7443", glow=0.2, patches=0.8, sway=0.0)
    bare = lambda x, y: (np.hypot(x - FIRE[0], y - FIRE[1]) > 1.15) * (pelt(x, y) > 0.05)
    land.strew("straw", straw, 90000, lambda x, y: bare(x, y) * (0.02 + wild(x, y)) * smooth(0.42, 0.66, fbm(x, y, 0.9, 5, 21)), 0.085, 0.05, (-14, 14, -6.4, 7), 0.02)
    land.strew("chaff", straw, 40000, lambda x, y: bare(x, y) * (0.1 + 0.5 * wild(x, y)) * smooth(0.44, 0.7, fbm(x, y, 1.6, 4, 33)), 0.022, 0.12, (-14, 14, -6.4, 7), 0.012)

    # the roof, out of the picture: daylight only comes in through the smoke hole
    smoke_hole = (-15.8, 0.8, 0.4, 8.9)  # its light falls on the field, down along the sun
    x0, x1, y0, y1 = smoke_hole
    slabs = [((x0 - 10 + x0) / 2 - 5, 4, 20, 40), (x1 + 15, 4, 30, 40), (0, y0 - 10, 80, 20), (0, y1 + 10, 80, 20)]
    rafters = [(x, 4, 0.42, 14) for x in (-11.2, -6.6, -2.4)]
    for ob in [kit.blocks("roof", [(x, y, 7, w, d, 0.2)], under.mat, 0) for x, y, w, d in slabs + rafters]:
        ob.visible_camera = ob.visible_diffuse = ob.visible_glossy = False

    return {
        "sun": {"azimuth": -58, "elevation": 40, "power": 4.4, "color": (1.0, 0.87, 0.7), "softness": 8},
        "sky": {"horizon": "#6d6558", "zenith": "#7d7a74", "power": 1.0},
        "exposure": 1.0,
        "air": {"dust": (0.19, 0.14, 0.09), "mist": 0.12},
    }
