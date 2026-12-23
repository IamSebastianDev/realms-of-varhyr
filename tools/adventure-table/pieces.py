"""The carved pieces that stand on the map of an adventure: one for each kind of place, and the figure the player moves.

Blender space as in ../battlefield/kit.py: X right, Y away from the player, Z up. One unit is one unit of the map. Each
piece stands at the origin on a turned foot of radius 0.54 and looks at the player, towards -Y.
"""
import math

import numpy as np

import kit
import sculpt
from field import glowing, paint
from kit import Mat, Matrix, metal, smooth, stone, wood
from sculpt import box, cap, cut, ell, smin


def turn(parts, at=(0, 0, 0), x=0.0, y=0.0, z=0.0, scale=1.0):
    """Turn around X, then Y, then Z (degrees), and move."""
    m = Matrix.Translation(kit.Vector(at)) @ Matrix.Rotation(math.radians(z), 4, "Z") @ Matrix.Rotation(math.radians(y), 4, "Y") @ Matrix.Rotation(math.radians(x), 4, "X") @ Matrix.Scale(scale, 4)
    for ob in parts:
        ob.matrix_world = m @ ob.matrix_world
    return parts


def cloth(name, one, two=None, stripes=0.0, axis=0):
    """Rough weave, dirty in the folds, in broad stripes if there is a second colour."""
    m = Mat(name)
    at = m.node("ShaderNodeSeparateXYZ")
    m.put(at.inputs[0], m.node("ShaderNodeTexCoord").outputs["Object"])
    col = one
    if two:
        wave = m.math("SINE", m.math("MULTIPLY", at.outputs[axis], stripes))
        col = m.mix(m.ramp(wave, [(0.46, 0.0), (0.54, 1.0)]), one, two)
    col = m.mix(0.5, col, m.ramp(m.noise(9, 5, 0.65), [(0.3, 0.3), (0.7, 0.72)]), "OVERLAY")
    col = m.mix(m.ramp(m.ao(0.12), [(0.35, 0.75), (0.9, 0.0)]), col, "#120c07")
    m.principled(col, 0.95, normal=m.bump(m.noise(70, 3), 0.25, 0.01), Specular_IOR_Level=0.15)
    return m.mat


def ivory(name, dark="#6b5330", mid="#c3ad82", light="#e8dcbc"):
    """Walrus ivory, brown in the cuts and rubbed bright where fingers hold it."""
    m = Mat(name)
    col = m.ramp(m.noise(5, 5, 0.6), [(0.3, mid), (0.65, light)])
    col = m.mix(m.ramp(m.ao(0.05), [(0.45, 0.95), (0.95, 0.0)]), col, dark)
    m.principled(col, 0.42, normal=m.bump(m.noise(30, 4), 0.12, 0.01), Specular_IOR_Level=0.45)
    return m.mat


class Stuff:
    """Materials the pieces share."""

    def __init__(self):
        self.foot = wood("foot", "#140c07", "#4a321f", axis="X", scale=1.6)
        self.oak = wood("piece", "#21160d", "#6d4f31", axis="Z", scale=1.8)
        self.iron = metal("piece-iron", "#8d8a84", "#25211d", 0.4, patina="#5a3820")
        self.gold = metal("piece-gold", "#c79a4c", "#4a3110", 0.3)
        self.bone = ivory("piece-bone", "#2a1e10", "#7d6c4c", "#a99a76")
        self.ivory = ivory("piece-ivory")
        self.dark = Mat("piece-dark")
        self.dark.principled("#080604", 0.95)
        self.dark = self.dark.mat
        self.ochre = Mat("piece-ochre")
        self.ochre.principled("#64210f", 0.9)
        self.ochre = self.ochre.mat


def foot(s, r=0.54, h=0.13):
    k = r / 0.54
    return [kit.lathe("foot", [(0, 0), (0.5 * k, 0), (0.54 * k, 0.025), (0.54 * k, h - 0.035), (0.5 * k, h), (0.45 * k, h - 0.005), (0.435 * k, h - 0.022), (0, h - 0.022)], s.foot, seg=64)]


def battle(s):
    """A shield before two crossed axes."""
    parts = foot(s)
    parts += turn(sculpt.shield(paint("war", "#64190f", "#a8987a", 0.0, 2.0), s.iron, 0.42), (0, -0.16, 0.47), x=52)
    for side in (-1, 1):
        axe = turn(sculpt.axe(s.oak, s.iron, 1.12), x=0, y=180, z=0 if side > 0 else 180)
        parts += turn(axe, (0.36 * side, 0.12, 1.1), x=-14, y=34 * side)
    return parts


def elite(s):
    """The antlered skull of something that should be dead."""

    def half(p):
        x, y, z = p[..., 0], p[..., 1], p[..., 2]
        d = ell(p, (0, 0.05, 0.12), (0.27, 0.31, 0.26))
        d = smin(d, ell(p, (0, -0.12, -0.06), (0.19, 0.16, 0.17)), 0.08)
        d = smin(d, cap(p, (0, -0.24, 0.1), (0.2, -0.17, 0.09), 0.05, 0.045), 0.04)  # brow
        d = smin(d, cap(p, (0.12, -0.2, -0.08), (0.24, -0.02, -0.03), 0.045, 0.035), 0.05)  # cheek
        d = cut(d, ell(p, (0.105, -0.26, 0.015), (0.075, 0.12, 0.07)), 0.02)
        d = cut(d, ell(p, (0.0, -0.29, -0.09), (0.032, 0.08, 0.055)), 0.012)
        d = cut(d, ell(p, (0.27, -0.05, 0.03), (0.06, 0.12, 0.1)), 0.03)
        jaw = smin(cap(p, (0.2, 0.0, -0.08), (0.17, -0.06, -0.24), 0.04), cap(p, (0.17, -0.06, -0.24), (0.0, -0.22, -0.28), 0.045, 0.05), 0.04)
        teeth = 0.012 * np.maximum(0, np.cos(x * 95)) * smooth(-0.13, -0.15, z) * smooth(-0.24, -0.2, z) * (y < -0.12)
        return np.minimum(d, jaw) + teeth

    def flip(p):
        q = p.copy()
        q[..., 0] = np.abs(q[..., 0])
        return half(q)

    head = [sculpt.carve("skull", flip, ((-0.36, -0.36, -0.36), (0.36, 0.42, 0.44)), 0.0185, s.bone)]
    for side in (-1, 1):
        beam = np.array([(0.16, 0.05, 0.3), (0.3, 0.1, 0.46), (0.46, 0.1, 0.66), (0.5, 0.05, 0.9)]) * [side, 1, 1]
        head.append(kit.tube("antler", beam, [0.045, 0.04, 0.03, 0.008], s.bone, seg=10))
        for a, b, r in (((0.3, 0.1, 0.46), (0.36, -0.06, 0.62), 0.028), ((0.4, 0.1, 0.58), (0.62, 0.08, 0.7), 0.026), ((0.24, 0.08, 0.4), (0.24, -0.1, 0.5), 0.024)):
            head.append(kit.tube("tine", np.array([a, b]) * [side, 1, 1], [r, 0.006], s.bone, seg=8))
    rocks = kit.rocks("cairn", stone("cairn", "#24221f", "#4a4640", "#6d675c", bump=0.6, scale=2), 4, 3, 0.7)
    parts = foot(s)
    for k, (x, y, z, r) in enumerate(((-0.2, -0.1, 0.17, 0.2), (0.2, -0.06, 0.16, 0.2), (0.0, 0.2, 0.18, 0.22), (0.02, -0.22, 0.14, 0.15), (0.0, 0.0, 0.3, 0.2))):
        ob = rocks.objects[k % 4].copy()
        ob.data = ob.data.copy()
        kit.link(ob)
        parts += turn([ob], (x, y, z), z=k * 71, scale=r)
    return parts + turn(head, (0, -0.03, 0.68), x=-24)


def event(s):
    """A rune stone: somebody has something to tell."""
    rock = stone("rune", "#33312d", "#67635a", "#928c7e", moss="#4b5228", moss_amount=0.35, bump=0.5, scale=1.6)
    parts = foot(s)
    parts += turn(sculpt.menhir(rock, s.ochre, ("r",), 1.0, 0.32, 2, 0.1, 0.024), (0, 0.08, 0.1), x=-24)
    small = kit.rocks("pebble", rock, 3, 3)
    for k, (x, y, r) in enumerate(((-0.33, -0.12, 0.1), (0.34, -0.06, 0.08), (0.28, 0.24, 0.12))):
        ob = small.objects[k].copy()
        ob.data = ob.data.copy()
        kit.link(ob)
        parts += turn([ob], (x, y, 0.13), scale=r)
    return parts


def shop(s):
    """A market stall under a striped awning."""
    parts = foot(s)
    for x in (-0.36, 0.36):
        parts.append(kit.tube("post", [(x, -0.24, 0.1), (x, -0.27, 0.74)], 0.022, s.oak, seg=8))
        parts.append(kit.tube("post", [(x, 0.24, 0.1), (x, 0.24, 0.96)], 0.022, s.oak, seg=8))
    u, v = np.meshgrid(np.linspace(-1, 1, 49), np.linspace(-1, 1, 33))
    sag = 0.05 * (1 - u**2) * (1 - v**2) + 0.012 * np.sin(u * 9.4) * smooth(-0.6, -1, v)
    V = np.stack([u * 0.48, v * 0.38 - 0.02, 0.89 + 0.17 * v - sag], -1)
    hem = V[0] + [0, -0.012, -0.09] + np.stack([0 * u[0], 0 * u[0], 0.03 * np.abs(np.sin(u[0] * math.pi * 3.5))], -1)
    V = np.concatenate([hem[None], V])
    i = (np.arange(33)[:, None] * 49 + np.arange(48)[None]).ravel()
    awning = kit.mesh("awning", V.reshape(-1, 3), np.stack([i, i + 1, i + 50, i + 49], 1), cloth("awning", "#38241c", "#6c624c", 22.0), None, True)
    awning.modifiers.new("solid", "SOLIDIFY").thickness = 0.016
    parts.append(awning)
    parts.append(kit.blocks("counter", [(0, -0.2, 0.1, 0.78, 0.2, 0.24), (0, -0.21, 0.34, 0.86, 0.27, 0.035)], s.oak, 0.008))
    sack, jar = cloth("sack", "#8d7548"), stone("clay", "#4a2716", "#8a4b2a", "#a9673e", bump=0.2, crack=0)
    for x, y, r in ((-0.27, -0.2, 0.085), (-0.13, -0.24, 0.07)):
        parts.append(kit.lathe("jar", [(0, 0), (r * 0.6, 0), (r, r * 0.9), (r * 0.75, r * 1.7), (r * 0.45, r * 1.95), (r * 0.55, r * 2.2), (r * 0.35, r * 2.2), (0, r * 1.9)], jar, (x, y, 0.375), 20))
    parts += [kit.lathe("bowl", [(0, 0.01), (0.05, 0), (0.115, 0.06), (0.105, 0.062), (0.0, 0.04)], s.foot, (0.1, -0.23, 0.375), 24)]
    parts.append(kit.scatter_real("silver", [(0.1 + 0.06 * math.cos(a) * q, -0.23 + 0.06 * math.sin(a) * q, 0.425 + 0.02 * (1 - q)) for a, q in ((0, 0), (1, 0.8), (2.2, 0.9), (3.4, 0.7), (4.4, 0.9), (5.5, 0.8))], 0.026, s.gold))
    for x, y, r in ((0.3, -0.18, 0.1), (0.42, 0.1, 0.13)):
        z = 0.375 if r < 0.11 else 0.11
        parts.append(kit.lathe("sack", [(0, 0), (r * 0.95, 0), (r * 1.1, r * 0.6), (r * 0.8, r * 1.4), (r * 0.3, r * 1.75), (r * 0.5, r * 2.1), (0, r * 1.95)], sack, (x, y, z), 20))
    return parts


def improve(s):
    """A tent, and a fire before it."""
    linen = cloth("linen", "#998860")
    a = math.radians(58)

    def tent(p):
        x, y, z = p[..., 0], p[..., 1], p[..., 2]
        side = np.abs(x) * math.sin(a) + z * math.cos(a) - 0.44 + 0.05 * np.sin(np.clip(z / 0.8, 0, 1) * math.pi)
        shell = np.maximum(np.maximum(side, np.abs(y) - 0.42 + 0.02 * np.sin(z * 9)), -z)
        inner = np.maximum(np.maximum(np.abs(x) * math.sin(a) + z * math.cos(a) - 0.375 + 0.05 * np.sin(np.clip(z / 0.8, 0, 1) * math.pi), np.abs(y + 0.2) - 0.56), -z - 0.1)
        fold = 0.004 * np.sin(y * 34 + 6 * x) * smooth(0.5, 0.1, z)
        return np.maximum(shell, -inner) + fold

    parts = foot(s)
    pole = [sculpt.carve("tent", tent, ((-0.6, -0.5, -0.05), (0.6, 0.5, 0.95)), 0.024, linen)]
    pole.append(kit.lathe("inside", [(0, 0), (0.42, 0), (0.0, 0.02)], s.dark, (0, 0.05, 0.004), 20))
    for y in (-0.44, 0.44):
        for side in (-1, 1):
            pole.append(kit.tube("pole", [(0.53 * side, y, 0), (-0.09 * side, y, 0.98)], 0.02, s.oak, seg=8))
    parts += turn(pole, (0.04, 0.12, 0.11), z=-24, scale=0.82)
    embers = glowing("camp-ember", "#ff4a0a", 0.45, 14.0)
    fire = (-0.24, -0.34, 0.12)
    for k in range(4):
        q = k * 0.8 + 0.3
        parts.append(kit.tube("log", [(fire[0] - 0.12 * math.cos(q), fire[1] - 0.12 * math.sin(q), 0.13), (fire[0] + 0.12 * math.cos(q), fire[1] + 0.12 * math.sin(q), 0.17)], 0.022, s.dark, seg=8))
    parts.append(kit.lathe("ember", [(0, 0.16), (0.03, 0.1), (0.07, 0.03), (0.08, 0.0), (0, 0)], embers, fire, 16))
    return parts


def final(s):
    """The enemy's standard, his spears and his shields around it."""
    parts = foot(s, 0.66, 0.15)
    parts.append(kit.tube("pole", [(0, 0.1, 0.1), (0, 0.06, 1.2), (0, 0.02, 2.12)], [0.036, 0.032, 0.026], s.oak, seg=12))
    parts.append(kit.tube("yard", [(-0.42, 0.0, 1.9), (0.42, 0.0, 1.9)], 0.022, s.oak, seg=10))
    parts += turn(sculpt.spear(s.oak, s.gold, 0.1), (0, 0.02, 2.08), scale=1.0)
    u, v = np.meshgrid(np.linspace(-1, 1, 41), np.linspace(0, 1, 61))
    wave = 0.045 * np.sin(u * 5 + v * 3.4) * (0.25 + v) + 0.03 * np.sin(u * 11 - v * 2) * v
    tail = 0.2 * np.maximum(0, v - 0.75) / 0.25 * (1 - np.abs(np.abs(u) - 0.5) * 2)
    V = np.stack([u * 0.38, -0.035 - 0.12 * v + wave, 1.88 - 1.05 * v - tail], -1).reshape(-1, 3)
    i = (np.arange(60)[:, None] * 41 + np.arange(40)[None]).ravel()
    flag = kit.mesh("banner", V, np.stack([i, i + 1, i + 42, i + 41], 1), cloth("banner", "#5e100d"), None, True)
    flag.modifiers.new("solid", "SOLIDIFY").thickness = 0.012
    parts.append(flag)

    def on_cloth(pts):  # a point of the cloth, a little before it
        out = []
        for px, py in pts:
            q, w = px / 0.38, py
            y = -0.035 - 0.12 * w + 0.045 * math.sin(q * 5 + w * 3.4) * (0.25 + w) + 0.03 * math.sin(q * 11 - w * 2) * w
            out.append((px, y - 0.018, 1.88 - 1.05 * w))
        return out

    ring = np.linspace(0, 2 * math.pi, 40)
    parts.append(kit.tube("sun", on_cloth([(0.2 * math.cos(q), 0.42 + 0.19 * math.sin(q)) for q in ring]), 0.018, s.gold, seg=8))
    for q in (0, math.pi / 2):
        parts.append(kit.tube("sun", on_cloth([(0.2 * k * math.cos(q), 0.42 + 0.19 * k * math.sin(q)) for k in np.linspace(-1, 1, 14)]), 0.016, s.gold, seg=8))
    for x, y, lean in ((-0.42, 0.2, -9), (0.42, 0.2, 9), (-0.2, 0.36, -4), (0.22, 0.36, 5)):
        parts += turn(sculpt.spear(s.oak, s.iron, 1.15), (x, y, 0.1), x=-4, y=lean)
    for x, y, col, z in ((-0.36, -0.16, "#2b2520", 24), (0.36, -0.18, "#7c2318", -22)):
        parts += turn(turn(sculpt.shield(paint(f"guard{x}", col, "#b9a884", 0.0, 2.0), s.iron, 0.28), x=62), (x, y, 0.36), z=z)
    return parts


def figure(s):
    """The player: a lord in ivory, both hands on his sword, as in the old game sets."""

    def body(p):
        x, y, z = p[..., 0], p[..., 1], p[..., 2]
        q = p.copy()
        q[..., 0] = np.abs(x)
        flat = q * np.array([1, 1.18, 1], np.float32)
        robe = cap(flat, (0, 0.02, 0.2), (0, 0.02, 0.74), 0.33, 0.2)
        a = np.arctan2(x, -y)
        robe = robe + 0.013 * np.sin(a * 13) * smooth(0.78, 0.3, z)
        d = smin(robe, cap(q, (0.02, 0.03, 0.8), (0.2, 0.03, 0.76), 0.1, 0.095), 0.07)  # shoulders
        cloak = np.maximum(cap(flat, (0, 0.07, 0.14), (0, 0.06, 0.82), 0.385, 0.24), -(y + 0.05 + 0.16 * smooth(0.5, 0.0, np.abs(x) - 0.12)))
        d = smin(d, cloak + 0.01 * np.sin(a * 17), 0.02)
        arm = smin(cap(q, (0.26, -0.02, 0.72), (0.29, -0.14, 0.52), 0.085, 0.075), cap(q, (0.29, -0.14, 0.52), (0.05, -0.31, 0.56), 0.07, 0.05), 0.03)
        d = smin(d, arm, 0.015)
        d = smin(d, ell(q, (0.035, -0.325, 0.565), (0.06, 0.05, 0.05)), 0.01)  # hands
        blade = box(p, (0, -0.325, 0.3), (0.045, 0.02, 0.22), 0.01)
        guard = np.minimum(box(p, (0, -0.325, 0.495), (0.13, 0.03, 0.02), 0.01), ell(p, (0, -0.325, 0.655), (0.05, 0.035, 0.04)))
        d = np.minimum(d, np.minimum(blade, guard))
        # His face is lifted to the player, who looks down on him.
        c, k = math.cos(math.radians(38)), math.sin(math.radians(38))
        v, w = (y - 0.0) / 1.18, (z - 0.9) / 1.18
        p = np.stack([x / 1.18, c * v - k * w + 0.03, k * v + c * w + 0.86], -1)
        x, y, z = p[..., 0], p[..., 1], p[..., 2]
        q = p.copy()
        q[..., 0] = np.abs(x)
        a = np.arctan2(x, -y)
        head = ell(q, (0, -0.03, 1.0), (0.125, 0.135, 0.16))
        hair = np.maximum(ell(q, (0, 0.035, 0.97), (0.165, 0.14, 0.2)) + 0.006 * np.sin(a * 24), -(y + 0.05))
        head = smin(head, hair, 0.012)
        beard = ell(q, (0, -0.115, 0.875), (0.105, 0.075, 0.12)) + 0.006 * np.sin(x * 120)
        head = smin(head, beard, 0.012)
        head = smin(head, cap(q, (0, -0.165, 1.03), (0, -0.185, 0.96), 0.014, 0.024), 0.01)  # nose
        head = smin(head, cap(q, (0.015, -0.15, 1.045), (0.085, -0.12, 1.04), 0.016), 0.01)
        head = cut(head, ell(q, (0.05, -0.17, 1.005), (0.022, 0.03, 0.017)), 0.006)
        head = smin(head, cap(q, (0.0, -0.18, 0.925), (0.06, -0.165, 0.905), 0.016, 0.012), 0.008)
        r = np.hypot(x, (y + 0.005) * 0.95)
        peaks = 0.035 * np.maximum(0, np.cos(a * 4)) ** 0.7
        crown = np.maximum(np.abs(r - 0.148) - 0.018, np.maximum(1.075 - z, z - 1.15 - peaks))
        band = np.maximum(np.abs(r - 0.156) - 0.02, np.abs(z - 1.085) - 0.016)
        return smin(d, np.minimum(head, np.minimum(crown, band)) * 1.18, 0.02)

    ob = sculpt.carve("lord", body, ((-0.5, -0.5, 0.02), (0.5, 0.55, 1.42)), 0.0165, s.ivory)
    base = kit.lathe("foot", [(0, 0), (0.41, 0), (0.44, 0.02), (0.44, 0.075), (0.41, 0.1), (0, 0.1)], s.ivory, seg=64)
    return turn([ob], (0, 0, -0.01)) + [base]


PIECES = {"battle": battle, "elite": elite, "event": event, "shop": shop, "improve": improve, "final": final, "figure": figure}
