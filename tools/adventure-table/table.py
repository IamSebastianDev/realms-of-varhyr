"""The table the map lies on: old oak in a dark hall, the gear of a warband pushed to its edges, candles between it.

What stands on the table becomes a model the game draws; everything flat (boards, map sheet, furs, crumbs, and the shadows
of the rest) goes into one picture seen from above. Blender's y is the map's -z.
"""
import math

import numpy as np

import kit
import pieces
import sculpt
from field import glowing, paint
from kit import Mat, fbm, leaf, metal, smooth, stone, wood
from pieces import turn

SHEET = (20, 30)  # the map, as in apps/web/src/features/adventure/lib/mapLayout.ts
LEFT, RIGHT, NEAR, FAR = -20, 20, -22, 29  # what the picture shows
FLAMES = []  # x, y, z of every wick


def boards(name):
    """Scrubbed oak, black in the seams, with stains, cuts and the rings of wet cups."""
    m = Mat(name)
    tint = m.attr("tint")
    turned = m.node("ShaderNodeMapping")
    m.put(turned.inputs[0], m.pos)
    turned.inputs["Scale"].default_value = (2.1, 0.13, 2.1)
    shift = m.node("ShaderNodeCombineXYZ", None, X=m.math("MULTIPLY", tint, 57.0), Y=m.math("MULTIPLY", tint, 91.0))
    at = m.node("ShaderNodeVectorMath", {"operation": "ADD"})
    m.put(at.inputs[0], turned.outputs[0])
    m.put(at.inputs[1], shift.outputs[0])
    grain, fine = m.noise(1.2, 7, 0.62, at.outputs[0], 1.8), m.noise(6.0, 7, 0.72, at.outputs[0], 0.5)
    col = m.ramp(grain, [(0.28, "#130c07"), (0.52, "#2e1f13"), (0.78, "#4a3522")])
    col = m.mix(0.6, col, m.ramp(fine, [(0.32, 0.2), (0.68, 0.74)]), "OVERLAY")
    col = m.mix(1.0, col, m.ramp(tint, [(0, 0.72), (1, 1.12)]), "MULTIPLY")
    stain = m.ramp(m.noise(0.22, 7, 0.68), [(0.44, 0.0), (0.66, 0.8)])
    col = m.mix(stain, col, "#0f0a06")
    col = m.mix(m.ramp(m.ao(0.35), [(0.4, 0.9), (0.95, 0.0)]), col, "#060402")
    cuts = m.math("MULTIPLY", m.cracks(0.5, width=0.004), m.ramp(m.noise(0.3, 3), [(0.52, 0.0), (0.6, 1.0)]))
    col = m.mix(cuts, col, "#0a0604")
    h = m.math("ADD", m.math("MULTIPLY", grain, 0.6), m.math("MULTIPLY", fine, 0.5))
    m.principled(col, m.mix(stain, 0.62, 0.55), normal=m.bump(h, 0.6, 0.06), Specular_IOR_Level=0.22)
    return m.mat


def tabletop():
    V, F, T, base, x = [], [], [], 0, -24.0
    edge = np.array([0, 0.015, 0.05])
    while x < 24:
        w = kit.rng.uniform(2.1, 3.3)
        u = np.concatenate([edge, np.linspace(0.15, w - 0.15, 14), w - edge[::-1]])
        drop = np.concatenate([[-0.22, -0.03, 0], np.zeros(14), [0, -0.03, -0.22]])
        v = np.arange(-26, 34, 0.25)
        X, Y = np.meshgrid(u + x, v)
        Z = drop + 0.03 * (fbm(X, Y * 0.3, 0.7, 3, 3) - 0.5) + kit.rng.normal(0, 0.012) - 0.02
        n, m = X.shape
        V.append(np.stack([X, Y, Z], -1).reshape(-1, 3))
        i = (np.arange(n - 1)[:, None] * m + np.arange(m - 1)[None]).ravel() + base
        F.append(np.stack([i, i + 1, i + m + 1, i + m], 1))
        T.append(np.full(n * m, kit.rng.random()))
        base += n * m
        x += w + kit.rng.uniform(0.0, 0.03)
    kit.mesh("table", np.concatenate(V), np.concatenate(F), boards("boards"), None, True, {"tint": np.concatenate(T)})


def sheet_edge(x, y):
    """Below 0 on the map sheet: a hide cut roughly square, frayed and torn."""
    x, y = np.asarray(x, float), np.asarray(y, float)
    d = np.maximum(np.abs(x) - SHEET[0] / 2, np.abs(y) - SHEET[1] / 2)
    fray = 0.34 * fbm(x, y, 0.5, 4, 40) + 0.2 * smooth(0.6, 0.8, fbm(x, y, 1.7, 3, 41)) + 0.07 * fbm(x, y, 6, 3, 42)
    return d + fray


def sheet():
    """Blank here; the game lays the map of the adventure over it."""
    m = Mat("hide")
    col = m.ramp(m.noise(0.35, 7, 0.62), [(0.3, "#b7ad98"), (0.55, "#d0c7b3"), (0.8, "#ddd6c4")])
    col = m.mix(0.35, col, m.ramp(m.noise(14, 6, 0.75), [(0.3, 0.3), (0.7, 0.72)]), "OVERLAY")
    veins = m.ramp(m.noise(0.9, 8, 0.7, dist=1.4), [(0.47, 0.0), (0.5, 0.3), (0.53, 0.0)])
    col = m.mix(veins, col, "#8f8168")
    worn = m.attr("worn")
    col = m.mix(worn, col, "#7a6a4f")
    lit = m.principled(col, 0.85, normal=m.bump(m.noise(26, 6, 0.7), 0.28, 0.02), Specular_IOR_Level=0.25)
    cut = m.node("ShaderNodeMixShader", None, Fac=m.math("LESS_THAN", m.attr("edge"), 0.0))
    m.nt.links.new(m.node("ShaderNodeBsdfTransparent").outputs[0], cut.inputs[1])
    m.nt.links.new(lit.outputs[0], cut.inputs[2])
    m.nt.links.new(cut.outputs[0], m.out.inputs[0])
    step = 0.05
    xs, ys = np.arange(-10.4, 10.41, step), np.arange(-15.4, 15.41, step)
    X, Y = np.meshgrid(xs, ys)
    d = sheet_edge(X, Y)
    folds = sum(np.exp(-(((q - at) / 0.1) ** 2)) for q, at in ((X, 0.0), (Y, 0.2), (Y, 7.8), (Y, -7.5)))
    Z = 0.05 + 0.14 * (fbm(X, Y, 0.28, 3, 8) - 0.4) * smooth(-0.4, -3, d) + 0.045 * folds
    corner = smooth(3.2, 0.0, np.hypot(np.abs(X) - 10, np.abs(Y) - 15))
    Z += 0.5 * corner**1.6 * np.where((X < 0) & (Y > 0) | (X > 0) & (Y < 0), 1, 0.25) + 0.05 * smooth(-0.8, 0, d) * fbm(X, Y, 0.8, 2, 3)
    nx, ny = len(xs), len(ys)
    i = (np.arange(ny - 1)[:, None] * nx + np.arange(nx - 1)[None]).ravel()
    F = np.stack([i, i + 1, i + nx + 1, i + nx], 1)
    F = F[(d.ravel()[F] < 0).any(1)]
    kit.mesh("sheet", np.stack([X, Y, Z], -1).reshape(-1, 3), F, m.mat, None, True, {"worn": (0.85 * smooth(-0.9, 0.05, d) ** 1.5).ravel(), "edge": d.ravel()})


def pelt():
    """A wolfskin under the far end of the map."""
    fur = leaf("fur", "#15110e", "#564b3e", patches=0.35, glow=0.1, sway=0.0)
    hair = kit.tufts("hair", fur, 14, 0.8, 0.022, 0.4, lean=1.5)

    def on(x, y):
        q = np.stack([np.asarray(x, float), np.asarray(y, float) - 19.2, 0 * np.asarray(x, float)], -1)
        d = sculpt.cap(q, (-7, 0, 0), (7, 0.4, 0), 3.6, 3.2)
        for a, b, r in (((-7, 1, 0), (-11.5, 4.2, 0), 1.4), ((-7, -1, 0), (-12.2, -3.6, 0), 1.4), ((7, 1, 0), (11.5, 4.4, 0), 1.3), ((7, -1, 0), (12.4, -3.0, 0), 1.3)):
            d = sculpt.smin(d, sculpt.cap(q, a, b, r, r * 0.6), 1.2)
        return d + 1.1 * (fbm(x, y, 0.6, 3, 9) - 0.5)

    x, y = kit.sample(60000, lambda x, y: smooth(0.1, -0.3, on(x, y)) * (sheet_edge(x, y) > -0.3), (-15, 15, 13, 27))
    kit.scatter("pelt", hair, np.column_stack([x, y, 0 * x]), scale=kit.rng.uniform(0.7, 1.25, len(x)))


def candle(x, y, r, h, wax, wick):
    """A tallow candle, melted down on one side, in its own drippings."""
    a0 = kit.rng.uniform(0, 6.28)

    def field(p):
        q = p - np.array([0, 0, 0], np.float32)
        a, k = np.arctan2(q[..., 1], q[..., 0]), np.hypot(q[..., 0], q[..., 1])
        z = q[..., 2]
        top = h - 0.16 * h * np.maximum(0, np.cos(a - a0)) * smooth(0.3 * r, r, k)
        runs = 0.09 * np.maximum(0, np.sin(a * 5 + a0)) ** 3 * smooth(0.0, h, z + 0.35 * h * np.sin(a * 3 + 2 * a0))
        d = np.maximum(k - r - runs - 0.03 * np.sin(z * 5 + a * 2), z - top)
        d = cut_(d, sculpt.ell(q, (0, 0, h + 0.06), (r * 0.72, r * 0.72, 0.2)), 0.05)
        pool = np.maximum(k - r * 1.35 - 0.16 * np.sin(a * 4 + a0) - 0.08 * np.sin(a * 7), z - 0.12)
        return np.maximum(sculpt.smin(d, pool, 0.14), -z)

    cut_ = sculpt.cut
    w = r * 1.8 + 0.2
    parts = [sculpt.carve("candle", field, ((-w, -w, -0.03), (w, w, h + 0.1)), 0.062, wax), kit.tube("wick", [(0, 0, h - 0.2), (0.03, 0, h + 0.05), (0.07, 0.02, h + 0.17)], [0.035, 0.03, 0.02], wick, seg=6)]
    return parts, (x + 0.05, y, h + 0.2)


def tallow():
    """Wax that glows from within, just under the flame."""
    m = Mat("wax")
    geo = m.node("ShaderNodeNewGeometry")
    col = m.ramp(m.noise(2.0, 4), [(0.3, "#a8956c"), (0.7, "#cdbd95")])
    ob = m.node("ShaderNodeSeparateXYZ")
    m.put(ob.inputs[0], m.node("ShaderNodeTexCoord").outputs["Generated"])
    warm = m.ramp(ob.outputs[2], [(0.35, 0.0), (1.0, 1.0)])
    m.principled(col, 0.45, Specular_IOR_Level=0.4, Emission_Color="#ff8a35", Emission_Strength=m.math("MULTIPLY", warm, 0.22))
    del geo
    return m.mat


def cluster(name, x, y, stands, iron, wax, wick, board):
    """Candles on a round of wood, held by an iron rim."""
    dish = kit.lathe("dish", [(0, 0), (1.62, 0), (1.7, 0.06), (1.7, 0.2), (1.6, 0.26), (1.5, 0.2), (0, 0.2)], board, seg=56)
    ring = np.linspace(0, 2 * math.pi, 57)
    parts = [dish, kit.tube("rim", np.stack([1.7 * np.cos(ring), 1.7 * np.sin(ring), 0 * ring + 0.13], 1), 0.05, iron, seg=8)]
    for dx, dy, r, h in stands:
        body, flame = candle(x + dx, y + dy, r, h, wax, wick)
        parts += turn(body, (dx, dy, 0.18))
        FLAMES.append((flame[0], flame[1], flame[2] + 0.18, 0.75 + 0.35 * r))
    tall = max(stands, key=lambda s: s[3])
    kit.light(x + tall[0] * 0.3, y + tall[1] * 0.3, tall[3] + 1.0, (1.0, 0.52, 0.2), 520, 0.5)
    return name, turn(parts, (x, y, 0.0), z=kit.rng.uniform(-3, 3))


def longship():
    """The keepsake of a lord by the sea."""
    hull = wood("model-hull", "#21150c", "#6b4c2e", axis="Y", scale=0.8)
    trim = wood("model-trim", "#1a1009", "#50371f", axis="Y", scale=0.8)
    parts = turn(sculpt.ship(hull, trim, 3.0), (0, 0, 0.62), z=90, scale=2.45)
    for y in (-1.6, 1.6):
        parts.append(kit.blocks("cradle", [(0, y, 0, 1.5, 0.28, 0.34)], trim, 0.04))
    parts.append(kit.tube("mast", [(0, 0.2, 0.6), (0, 0.2, 2.9)], [0.085, 0.06], trim, seg=10))
    q = np.linspace(-1, 1, 60)
    parts.append(kit.tube("yard", [(-1.75, 0.12, 2.25), (1.75, 0.12, 2.25)], 0.05, trim, seg=8))
    parts.append(kit.tube("sail", np.stack([q * 1.6, 0 * q + 0.1, 2.1 - 0.05 * np.cos(q * 14)], 1), 0.17 * (1 - 0.3 * q**6) * (1 + 0.16 * np.abs(np.sin(q * 7))), pieces.cloth("sail", "#7d7058"), seg=14))
    return parts


def bowl(turned, silver, coins=34):
    """A turned bowl, full of hacked silver."""
    q, a = kit.rng.random(coins), kit.rng.uniform(0, 6.28, coins)
    hoard = np.column_stack([0.62 * np.sqrt(q) * np.cos(a), 0.62 * np.sqrt(q) * np.sin(a), 0.34 + 0.3 * (1 - q) + kit.rng.uniform(0, 0.08, coins)])
    dish = [(0, 0.08), (0.5, 0), (0.62, 0.05), (1.05, 0.5), (1.12, 0.78), (1.04, 0.8), (0.9, 0.5), (0.45, 0.2), (0, 0.18)]
    return [kit.lathe("bowl", dish, turned, seg=48), kit.scatter_real("coins", hoard, 0.2, silver)]


def cup(turned, ale):
    side = [(0, 0), (0.62, 0), (0.66, 0.06), (0.74, 0.7), (0.72, 1.35), (0.66, 1.35), (0.66, 1.0), (0, 1.0)]
    return [kit.lathe("cup", side, turned, seg=40), kit.lathe("ale", [(0, 1.06), (0.66, 1.06)], ale, seg=30)]


def jug(clay):
    side = [(0, 0), (0.75, 0), (1.15, 0.6), (1.25, 1.3), (0.95, 2.0), (0.55, 2.4), (0.55, 2.8), (0.72, 3.05), (0.62, 3.05), (0.45, 2.8), (0.42, 2.4), (0, 2.2)]
    return [kit.lathe("jug", side, clay, seg=48), kit.tube("handle", [(0.55, 0, 2.75), (1.15, 0, 2.75), (1.45, 0, 2.2), (1.2, 0, 1.55)], 0.13, clay, seg=10)]


def armring(silver):
    a = np.linspace(0.25, 6.0, 60)
    return [kit.tube("armring", np.stack([0.62 * np.cos(a) + 0.045 * np.cos(9 * a + k), 0.62 * np.sin(a) + 0.045 * np.sin(9 * a + k), 0.1 + 0.05 * np.sin(9 * a + k)], 1), 0.06, silver, seg=8) for k in (0, 2.1, 4.2)]


def props(s):
    """Models by name, already in their places. Left and right leave room for the map."""
    iron, steel = metal("iron", "#6f6d68", "#1c1917", 0.42, patina="#4a2f1c", scale=0.35), metal("steel", "#8d9091", "#2f2d2b", 0.3, patina="#4b3520", scale=0.25)
    brass, wick = metal("brass", "#95733a", "#2e210f", 0.32, patina="#3a2c18", scale=0.4), glowing("wick", "#ff7a20", 3.0, 1.0)
    turned, wax = wood("turned", "#1b110a", "#5a3f27", axis="X", scale=0.35), tallow()
    leather = stone("leather", "#1a0f09", "#3a2415", "#54361f", bump=0.3, crack=0, scale=0.8)
    horn = stone("horn", "#17120d", "#4b3b29", "#8a7552", bump=0.15, scale=0.35, crack=0)
    made = [
        cluster("candles-1", -12.9, -4.2, ((-0.35, 0.3, 0.6, 2.5), (0.7, -0.35, 0.46, 1.3)), iron, wax, wick, turned),
        cluster("candles-2", 13.0, 4.4, ((0.2, 0.35, 0.62, 2.9), (-0.65, -0.45, 0.48, 1.7), (0.75, -0.6, 0.4, 0.9)), iron, wax, wick, turned),
        cluster("candles-3", -13.3, 16.6, ((0.1, 0.2, 0.64, 3.0), (-0.6, -0.65, 0.42, 1.4)), iron, wax, wick, turned),
        cluster("candles-4", 12.7, -13.6, ((-0.2, 0.2, 0.6, 2.1), (0.7, -0.4, 0.44, 1.1)), iron, wax, wick, turned),
    ]
    made.append(("horn", turn(sculpt.drinking_horn(horn, brass), (-13.0, -14.0, 0.05), z=205, scale=4.8)))
    made.append(("sword", turn(sculpt.sword(steel, brass, s.dark, leather, 1.95), (-12.6, 0.6, 0.24), x=90, z=2.5, scale=4.4)))
    made.append(("ship", turn(longship(), (13.0, -4.6, 0.0), z=-4)))
    made.append(("axe", turn(sculpt.axe(wood("haft", "#21160d", "#5f452b", axis="Y", scale=0.4), steel, 1.2), (12.3, 16.2, 0.32), x=90, z=-9, scale=5.0)))
    silver = metal("silver", "#b9b7b0", "#3a3733", 0.28, scale=0.5)
    made.append(("silver", turn(bowl(turned, silver), (-12.6, 11.9, 0.0))))
    spilt = [(-11.1 + kit.rng.normal(0, 0.5), 10.6 + kit.rng.normal(0, 0.5), 0.03) for _ in range(7)]
    made.append(("spilt", [kit.scatter_real("spilt", spilt, 0.2, silver), *turn(armring(silver), (-13.9, 9.9, 0))]))
    made.append(("cup", turn(cup(turned, s.dark), (12.3, 8.1, 0.0))))
    clay = stone("clay", "#2c1a10", "#54331f", "#74492c", bump=0.25, crack=0, scale=0.6)
    made.append(("jug", turn(jug(clay), (15.0, 9.6, 0.0), z=-50)))
    beam = np.array([(0, 0, 0.3), (1.6, 0.5, 0.75), (3.4, 0.4, 1.0), (5.0, -0.6, 0.9), (6.0, -2.0, 0.6)])
    t = np.linspace(0, 4, 40)
    way = np.stack([np.interp(t, range(5), beam[:, k]) for k in range(3)], 1)
    antler = [kit.tube("beam", way, np.linspace(0.3, 0.07, 40), s.bone, seg=14)]
    for i, d, long in ((6, (0.5, 1.9, 0.35), 1), (14, (1.0, 2.2, 0.4), 1), (22, (1.5, 1.8, 0.3), 1), (31, (1.7, 0.6, 0.1), 1)):
        p = way[i]
        q = np.linspace(0, 1, 14)[:, None] * long
        antler.append(kit.tube("tine", p + np.array(d) * q + np.array([0, 0, 0.35]) * np.sin(q * 3), np.linspace(0.19, 0.02, 14), s.bone, seg=10))
    made.append(("antler", turn(antler, (2.2, 17.8, 0.35), z=8)))
    knife = [(-0.24, -3.0, 0.1), (0.2, -3.0, 0.1), (0.24, 0.1, 0.1), (-0.05, 0.75, 0.08), (-0.24, 0.0, 0.1)]
    V = [(x, y, z + d) for d in (0.0, 0.05) for x, y, z in knife]
    F = [[4, 3, 2, 1, 0], [5, 6, 7, 8, 9]] + [[k, (k + 1) % 5, 5 + (k + 1) % 5, 5 + k] for k in range(5)]
    seax = [kit.mesh("seax", V, F, steel), kit.tube("hilt", [(-0.02, -5.2, 0.17), (0, -4.2, 0.18), (0, -2.95, 0.15)], [0.24, 0.2, 0.18], horn, seg=14), kit.tube("ferrule", [(0, -3.15, 0.15), (0, -2.9, 0.15)], 0.23, brass, seg=14)]
    made.append(("seax", turn(seax, (6.4, -16.6, 0.0), z=64)))
    return made


def crumbs():
    """What a long evening leaves behind: straw, wax and splinters."""
    straw = leaf("straw", "#3b2d17", "#8d7443", glow=0.2, patches=0.8, sway=0.0)
    off = lambda x, y: (sheet_edge(x, y) > 0.05) * smooth(0.45, 0.7, fbm(x, y, 0.25, 4, 21))
    x, y = kit.sample(5000, off, (LEFT, RIGHT, NEAR, 17))
    kit.foliage(np.column_stack([x, y, 0 * x + 0.04]), np.tile([0.0, 0.0, 1.0], (len(x), 1)), 0.22, straw, "straw", squash=0.07)
    x, y = kit.sample(3000, off, (LEFT, RIGHT, NEAR, 17))
    kit.scatter("grit", kit.rocks("crumb", stone("crumb", "#2a2018", "#57432d", "#7a6142"), 4, 2), np.column_stack([x, y, 0 * x + 0.02]), scale=kit.rng.uniform(0.02, 0.06, len(x)))


def build(s):
    tabletop()
    sheet()
    pelt()
    crumbs()
    return props(s)
