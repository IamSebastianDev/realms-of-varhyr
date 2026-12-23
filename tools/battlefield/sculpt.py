"""The dragon's skull, the rune stone and the arms left by the road, sculpted from distance fields.

Every sculpture is made around the origin, facing +X with Z up, and then put in place with `place`.
"""
import math

import numpy as np
import pyopenvdb as vdb

import kit
from kit import Matrix, Vector, fbm, smooth


# ── distance fields ──────────────────────────────────────────────────────────
def ell(p, c, r):
    q, r = p - np.array(c, np.float32), np.array(r, np.float32)
    k = np.linalg.norm(q / r, axis=-1)
    return k * (k - 1) / np.maximum(np.linalg.norm(q / r**2, axis=-1), 1e-6)


def cap(p, a, b, ra, rb=None):
    a, b = np.array(a, np.float32), np.array(b, np.float32)
    e = b - a
    t = np.clip((p - a) @ e / (e @ e), 0, 1)
    return np.linalg.norm(p - a - t[..., None] * e, axis=-1) - (ra + ((ra if rb is None else rb) - ra) * t)


def box(p, c, half, r=0.0):
    q = np.abs(p - np.array(c, np.float32)) - (np.array(half, np.float32) - r)
    return np.linalg.norm(np.maximum(q, 0), axis=-1) + np.minimum(q.max(-1), 0) - r


def smin(a, b, k=0.1):
    h = np.clip(0.5 + 0.5 * (b - a) / k, 0, 1)
    return b + (a - b) * h - k * h * (1 - h)


def cut(a, b, k=0.03):
    return -smin(-a, b, k)


def both(f, p):
    """Mirror a half across the XZ plane."""
    q = p.copy()
    q[..., 1] = np.abs(q[..., 1])
    return f(q)


def carve(name, field, bounds, voxel, mat):
    """Turn a distance field into a mesh."""
    lo, hi = np.array(bounds[0], float), np.array(bounds[1], float)
    n = np.ceil((hi - lo) / voxel).astype(int) + 1
    out = np.empty(n, np.float32)
    ys, zs = np.meshgrid(np.arange(n[1]) * voxel + lo[1], np.arange(n[2]) * voxel + lo[2], indexing="ij")
    for i in range(0, n[0], 24):  # in slices, to stay small in memory
        xs = np.arange(i, min(i + 24, n[0])) * voxel + lo[0]
        P = np.empty((len(xs), n[1], n[2], 3), np.float32)
        P[..., 0], P[..., 1], P[..., 2] = xs[:, None, None], ys, zs
        out[i : i + len(xs)] = field(P)
    grid = vdb.FloatGrid(1.0)
    grid.copyFromArray(np.clip(out / voxel, -4, 4))
    V, Q = grid.convertToQuads()
    return kit.mesh(name, V * voxel + lo, Q[:, ::-1].astype(np.int32), mat, None, True)


def place(objects, at, scale=1.0, yaw=0.0, pitch=0.0, roll=0.0):
    """Angles in degrees; pitch lifts the face to the sky."""
    turn = Matrix.Translation(Vector(at)) @ Matrix.Rotation(math.radians(yaw), 4, "Z") @ Matrix.Rotation(math.radians(-pitch), 4, "Y") @ Matrix.Rotation(math.radians(roll), 4, "X") @ Matrix.Scale(scale, 4)
    for ob in objects:
        ob.matrix_world = turn @ ob.matrix_world
    return turn


# ── the dragon ───────────────────────────────────────────────────────────────
def skull(bone, horn, dark):

    def half(p):
        x, y, z = p[..., 0], p[..., 1], p[..., 2]
        flat = p * np.array([1, 1, 1.25], np.float32)
        d = smin(ell(p, (-0.12, 0, 0.24), (0.52, 0.42, 0.32)), cap(flat, (0.1, 0, 0.24), (1.42, 0, 0.0), 0.37, 0.2), 0.14)
        d = smin(d, ell(p, (1.5, 0, 0.0), (0.24, 0.23, 0.17)), 0.08)
        d = smin(d, cap(p, (-0.1, 0.33, 0.44), (0.62, 0.3, 0.33), 0.12, 0.06), 0.05)  # brow
        d = smin(d, cap(p, (0.62, 0.3, 0.02), (-0.4, 0.56, -0.1), 0.09, 0.11), 0.07)  # cheek
        d = smin(d, cap(p, (-0.32, 0.1, 0.42), (-0.62, 0.42, 0.5), 0.15, 0.12), 0.1)
        for k in range(6):  # knobs down the ridge of the snout
            d = smin(d, ell(p, (0.45 + 0.17 * k, 0.0, 0.43 - 0.062 * k), (0.07, 0.035, 0.06 - 0.005 * k)), 0.04)
        d = cut(d, ell(p, (0.27, 0.4, 0.2), (0.2, 0.2, 0.135)), 0.03)
        d = cut(d, ell(p, (-0.18, 0.46, 0.06), (0.17, 0.2, 0.1)), 0.03)
        d = cut(d, ell(p, (0.78, 0.3, 0.1), (0.2, 0.13, 0.075)), 0.03)
        d = cut(d, ell(p, (1.45, 0.13, 0.13), (0.12, 0.05, 0.07)), 0.02)
        d = cut(d, box(p, (1.0, 0, -0.42), (0.95, 1.0, 0.3), 0.05), 0.04)
        jaw = smin(cap(p, (-0.42, 0.5, -0.16), (0.2, 0.4, -0.42), 0.12, 0.1), cap(p, (0.2, 0.4, -0.42), (1.3, 0.08, -0.56), 0.1, 0.075), 0.08)
        crack = 0.007 * np.sin(17 * x + 5 * np.sin(9 * y + 4 * z)) * np.sin(23 * z + 7 * x)
        return np.minimum(d, jaw) + crack

    parts = [carve("skull", lambda p: both(half, p), ((-0.95, -0.85, -0.75), (1.85, 0.85, 0.75)), 0.0125, bone)]
    for s in (-1, 1):
        for a, b, c, d, r in (((-0.5, 0.34, 0.5), (-1.1, 0.5, 0.95), (-1.75, 0.85, 0.9), (-2.05, 1.15, 1.3), 0.15), ((-0.55, 0.5, 0.36), (-1.0, 0.85, 0.55), (-1.4, 1.2, 0.4), (-1.55, 1.5, 0.62), 0.1), ((-0.42, 0.58, -0.04), (-0.75, 0.9, 0.0), (-0.95, 1.1, -0.12), (-1.0, 1.32, 0.02), 0.075)):
            t = np.linspace(0, 1, 44)[:, None]
            a, b, c, d = (np.array(q, float) * [1, s, 1] for q in (a, b, c, d))
            P = a * (1 - t) ** 3 + 3 * b * t * (1 - t) ** 2 + 3 * c * t**2 * (1 - t) + d * t**3
            ring = 1 + 0.07 * np.abs(np.sin(np.linspace(0, 1, 44) * 40)) * np.linspace(1, 0.2, 44)
            parts.append(kit.tube("horn", P, (r * (1 - t[:, 0]) ** 0.75 + 0.005) * ring, horn, seg=16))
        for k in range(9):  # teeth, above and below
            x = 0.5 + 0.12 * k
            y = s * (0.31 - 0.13 * ((x - 0.5) / 1.0) ** 1.4)
            long = 0.13 + 0.09 * (k in (3, 7)) + kit.rng.uniform(0, 0.03)
            parts.append(kit.tube("tooth", [(x, y, -0.08), (x - 0.01, y * 1.05, -0.08 - long * 0.6), (x - 0.04, y * 1.03, -0.08 - long)], [0.034, 0.022, 0.002], bone, seg=8))
            if k < 8:
                parts.append(kit.tube("tooth", [(x + 0.06, y * 0.95, -0.46 - 0.008 * k), (x + 0.05, y * 0.97, -0.32 - 0.01 * k)], [0.026, 0.002], bone, seg=8))
        parts.append(kit.lathe("eye", [(0, -0.07), (0.05, -0.05), (0.075, 0), (0.05, 0.05), (0, 0.07)], dark, (0.27, 0.27 * s, 0.19), 18))
    parts.append(kit.lathe("throat", [(0, -0.09), (0.26, -0.08), (0.28, 0.0), (0, 0.06)], dark, (0.35, 0, -0.26), 24))
    return parts


def spine(P, size, bone, ribs):
    """Vertebrae along P (x, y, z); `ribs[i]` is how far the ribs of the i-th reach."""

    def bead(p):
        d = ell(p, (0, 0, 0), (0.5, 0.42, 0.4))
        d = smin(d, cap(p, (0.0, 0, 0.3), (-0.26, 0, 1.08), 0.17, 0.05), 0.12)
        q = p.copy()
        q[..., 1] = np.abs(q[..., 1])
        d = smin(d, cap(q, (0, 0.3, 0.1), (-0.12, 0.92, 0.16), 0.15, 0.07), 0.1)
        return smin(d, cap(q, (0.2, 0.2, 0.26), (0.5, 0.26, 0.34), 0.09, 0.05), 0.06)

    col = kit.source("vertebra")
    ob = carve("vertebra0", bead, ((-0.7, -1.1, -0.5), (0.7, 1.1, 1.25)), 0.035, bone)
    for c in ob.users_collection:
        c.objects.unlink(ob)
    col.objects.link(ob)
    d = np.gradient(P, axis=0)
    yaw = np.arctan2(-d[:, 1], -d[:, 0])
    rot = np.column_stack([kit.rng.normal(0, 0.12, len(P)), kit.rng.normal(0, 0.06, len(P)), yaw])
    kit.scatter("spine", col, P, rot, size)
    parts = []
    for i in np.nonzero(ribs > 0)[0]:
        side = np.array([-math.sin(yaw[i]), math.cos(yaw[i])])
        for s in (-1, 1):
            r = ribs[i] * kit.rng.uniform(0.82, 1.08)
            if kit.rng.random() < 0.12:
                continue
            t = np.linspace(0, 1, 22)
            out = r * (0.25 + 1.0 * np.sin(t * 2.35) ** 0.9 * 0.62)
            up = P[i, 2] + size[i] * 0.1 + r * (1.12 * np.sin(np.clip(t * 1.75, 0, math.pi)) - 0.55 * t**2)
            back = np.array([math.cos(yaw[i]), math.sin(yaw[i])]) * r * 0.35
            Q = np.column_stack([P[i, 0] + s * side[0] * out + back[0] * t, P[i, 1] + s * side[1] * out + back[1] * t, up])
            parts.append(kit.tube("rib", Q, 0.085 * r * (1.05 - 0.75 * t) + 0.008, bone, seg=10))
    return parts


# ── the helmet of a fallen giant ─────────────────────────────────────────────


# ── arms ─────────────────────────────────────────────────────────────────────
def sword(iron, fittings, stones, grip, length=2.4):
    """A ring-hilted long sword, point down along -Z."""
    n = 40
    t = np.linspace(0, 1, n)
    w = 0.105 * (1 - 0.18 * t) * np.clip((1 - t) / 0.09, 0, 1) ** 0.7
    prof = np.array([(-1, 0), (-0.62, 0.8), (-0.36, 0.9), (-0.24, 0.35), (0.24, 0.35), (0.36, 0.9), (0.62, 0.8), (1, 0), (0.62, -0.8), (0.36, -0.9), (0.24, -0.35), (-0.24, -0.35), (-0.36, -0.9), (-0.62, -0.8)])
    m = len(prof)
    V = np.concatenate([np.column_stack([prof[:, 0] * w[i], prof[:, 1] * 0.022, np.full(m, -length * t[i])]) for i in range(n)])
    F = [[i * m + j, i * m + (j + 1) % m, (i + 1) * m + (j + 1) % m, (i + 1) * m + j] for i in range(n - 1) for j in range(m)]
    a = np.linspace(0, 2 * math.pi, 25)
    return [
        kit.mesh("blade", V, np.array(F), iron),
        kit.blocks("guard", [(0, 0, 0.0, 0.46, 0.13, 0.05), (0, 0, 0.075, 0.42, 0.12, 0.04), (0, 0, 0.5, 0.34, 0.12, 0.05)], fittings, 0.015),
        kit.blocks("inlay", [(0, 0, 0.05, 0.4, 0.11, 0.025)] + [(q, 0, 0.6, 0.07, 0.115, 0.06) for q in (-0.08, 0.0, 0.08)], stones, 0.004),
        kit.tube("grip", [(0, 0, 0.11), (0, 0, 0.3), (0, 0, 0.5)], [0.055, 0.062, 0.05], grip, seg=14),
        kit.tube("rings", [(0, 0, z) for z in (0.29, 0.32)], 0.069, fittings, seg=14),
        kit.blocks("pommel", [(0, 0, 0.55, 0.3, 0.1, 0.06), (0, 0, 0.6, 0.22, 0.09, 0.07), (0, 0, 0.66, 0.1, 0.08, 0.06)], fittings, 0.018),
        kit.tube("ring", np.stack([0.17 + 0.05 * np.cos(a), 0.06 + 0 * a, 0.6 + 0.05 * np.sin(a)], 1), 0.015, fittings, seg=8),
    ]


def shield(paint, iron, r=0.36, near=True):
    """Round, of painted boards, with an iron boss; it lies on its back."""
    face = kit.lathe("shield", [(0, 0.05), (r * 0.5, 0.043), (r * 0.96, 0.02), (r, 0.0), (r * 0.9, -0.01), (0, 0.02)], paint, seg=56)
    if not near:
        return [face, kit.lathe("boss", [(0, 0.09), (0.03, 0.07), (0.035, 0.03), (0, 0.03)], iron, seg=12)]
    a = np.linspace(0, 2 * math.pi, 49)
    rim = kit.tube("rim", np.stack([r * np.cos(a), r * np.sin(a), 0 * a + 0.01], 1), 0.016, iron, seg=8)
    boss = kit.lathe("boss", [(0, 0.17), (0.035, 0.155), (0.075, 0.11), (0.082, 0.07), (0.115, 0.055), (0.12, 0.04), (0, 0.04)], iron, seg=28)
    studs = [(0.62 * r * math.cos(q), 0.62 * r * math.sin(q), 0.035, 0.026, 0.026, 0.02) for q in np.arange(6) * math.pi / 3]
    return [face, rim, boss, kit.blocks("studs", studs, iron, 0.006)]


def spear(shaft, iron, length=1.8):
    """Planted point up."""
    blade = [(-0.014, -0.02), (-0.05, 0.08), (0.0, 0.34), (0.05, 0.08), (0.014, -0.02)]
    V = [(x, 0, z + length) for x, z in blade] + [(0, 0.014, length + 0.09), (0, -0.014, length + 0.09)]
    F = [[i, i + 1, k] for k in (5, 6) for i in range(4)]
    return [kit.tube("shaft", [(0, 0, 0), (0.008, 0, length / 2), (0, 0, length)], [0.019, 0.018, 0.014], shaft), kit.mesh("point", V, F, iron), kit.tube("socket", [(0, 0, length - 0.12), (0, 0, length + 0.02)], [0.023, 0.017], iron)]


def axe(shaft, iron, length=1.1):
    """A bearded axe, head down in the ground, its haft in the air."""
    n = 14
    q = np.linspace(-1, 1, n)
    edge = np.column_stack([0.3 + 0.03 * (1 - q**2), 0 * q, -0.02 + 0.17 * q - 0.05 * (q < 0) * q**2])
    root = np.column_stack([np.full(n, 0.02), 0 * q, 0.05 * q])
    V = np.concatenate([edge, root + [0, 0.028, 0], root - [0, 0.028, 0]])
    F = [[i, i + 1, k * n + i + 1, k * n + i] for k in (1, 2) for i in range(n - 1)]
    return [kit.tube("haft", [(0, 0, -0.09), (0.012, 0, length * 0.5), (-0.02, 0, length)], [0.026, 0.021, 0.026], shaft), kit.mesh("head", V, F, iron), kit.blocks("eye", [(0, 0, -0.065, 0.08, 0.07, 0.13)], iron, 0.012)]


def fire_basket(iron, coals):
    """An iron basket of embers on three legs. The flame itself is live."""
    parts = [kit.lathe("coals", [(0, 0.62), (0.13, 0.61), (0.2, 0.56), (0, 0.5)], coals, seg=20)]
    a = np.linspace(0, 2 * math.pi, 33)
    for r, z, w in ((0.27, 0.68, 0.02), (0.23, 0.55, 0.014), (0.15, 0.45, 0.014)):
        parts.append(kit.tube("hoop", np.stack([r * np.cos(a), r * np.sin(a), 0 * a + z], 1), w, iron))
    for k in range(9):
        c = np.array([math.cos(k * 2 * math.pi / 9), math.sin(k * 2 * math.pi / 9), 0])
        parts.append(kit.tube("bar", [c * 0.05 + [0, 0, 0.43], c * 0.16 + [0, 0, 0.45], c * 0.235 + [0, 0, 0.55], c * 0.28 + [0, 0, 0.74]], 0.011, iron, seg=6))
    for k in range(3):
        c = np.array([math.cos(k * 2 * math.pi / 3 + 0.5), math.sin(k * 2 * math.pi / 3 + 0.5), 0])
        parts.append(kit.tube("leg", [c * 0.32, c * 0.06 + [0, 0, 0.4], c * -0.1 + [0, 0, 0.56]], 0.02, iron))
    return parts


# ── ships and gear ───────────────────────────────────────────────────────────
def ship(hull, trim, length=3.0, stem=True):
    """Clinker-built and open, its bow towards +X, a carved dragon's neck at the stem."""
    n, m = 90, 29
    u = np.linspace(-1, 1, n)
    half = 0.29 * (1 - np.abs(u) ** 2.4) ** 0.85 + 0.012
    end = np.maximum(np.abs(u) - 0.72, 0) / 0.28
    sheer, keel = 0.2 + 0.07 * u**2 + 0.34 * end**2, -0.13 + 0.38 * end**2.2
    a = np.linspace(-math.pi / 2, math.pi / 2, m)
    lap = 1 + 0.03 * ((np.abs(a) / (math.pi / 2) * 6) % 1)  # overlapping strakes
    V = np.concatenate([np.column_stack([np.full(m, u[i] * length / 2), half[i] * np.sign(np.sin(a)) * np.abs(np.sin(a)) ** 0.75 * lap, sheer[i] - (sheer[i] - keel[i]) * np.cos(a) ** 0.85]) for i in range(n)])
    F = np.array([[i * m + j, i * m + j + 1, (i + 1) * m + j + 1, (i + 1) * m + j] for i in range(n - 1) for j in range(m - 1)])
    parts = [kit.mesh("hull", V, F, hull)]
    parts[0].modifiers.new("solid", "SOLIDIFY").thickness = 0.018
    grid = V.reshape(n, m, 3)
    parts += [kit.tube("rail", grid[:, s] + [0, 0, 0.01], 0.019, trim) for s in (0, m - 1)]
    for i in range(12, n - 12, 5):  # frames
        parts.append(kit.tube("frame", grid[i] * [1, 0.95, 1] + [0, 0, 0.012], 0.012, trim, seg=6))
    parts.append(kit.blocks("thwarts", [(x * length / 2, 0, 0.13, 0.055, 0.5 * (1 - abs(x) ** 2.4), 0.022) for x in np.linspace(-0.62, 0.62, 7)], trim, 0.005))
    if stem:
        t, x0, z0 = np.linspace(0, 1, 30), length / 2, float(sheer[-1])
        neck = np.stack([x0 + 0.2 * np.sin(t * 2.1) + 0.04 * t, 0 * t, z0 * 0.75 + 0.78 * t], 1)
        parts.append(kit.tube("stem", neck, 0.052 * (1 - 0.35 * t), trim, seg=12))
        head = lambda p: smin(smin(ell(p, (0.03, 0, 0.02), (0.1, 0.055, 0.07)), cap(p, (0.06, 0, 0.03), (0.25, 0, -0.01), 0.045, 0.026), 0.03), np.minimum(cap(p, (0.06, 0, -0.03), (0.21, 0, -0.085), 0.026, 0.014), cap(p, (-0.02, 0, 0.06), (-0.15, 0, 0.13), 0.026, 0.008)), 0.02)
        dragon = carve("dragon", head, ((-0.2, -0.1, -0.13), (0.32, 0.1, 0.18)), 0.008, trim)
        dragon.matrix_world = Matrix.Translation(Vector(neck[-1].tolist()))
        parts.append(dragon)
        parts.append(kit.tube("stern", np.stack([-x0 - 0.16 * np.sin(t * 1.9), 0 * t, z0 * 0.75 + 0.6 * t], 1), 0.05 * (1 - 0.4 * t), trim, seg=10))
    return parts


def sledge(wooden, hide, rope):
    """Two runners and a load of furs, its front towards +X."""
    t = np.linspace(0, 1, 26)
    parts = []
    for s in (-1, 1):
        x = -0.75 + 1.55 * t
        parts.append(kit.tube("runner", np.stack([x - 0.22 * smooth(0.86, 1, t), 0 * t + 0.27 * s, 0.03 + 0.42 * smooth(0.7, 1.0, t) ** 1.4], 1), 0.026, wooden))
        parts.append(kit.tube("side", [(-0.72, 0.25 * s, 0.2), (0.35, 0.25 * s, 0.2), (0.62, 0.27 * s, 0.24)], 0.018, wooden))
        parts += [kit.tube("post", [(x, 0.27 * s, 0.03), (x, 0.25 * s, 0.2)], 0.018, wooden, seg=6) for x in (-0.6, -0.15, 0.3)]
    parts.append(kit.blocks("slats", [(x, 0, 0.2, 0.09, 0.58, 0.018) for x in np.linspace(-0.68, 0.38, 9)], wooden, 0.005, 0.004))
    for x, y, z, long, r, turn in ((-0.42, 0.0, 0.33, 0.5, 0.13, 1.5), (-0.12, 0.02, 0.32, 0.5, 0.115, 1.62), (-0.28, 0.0, 0.51, 0.46, 0.11, 1.55)):
        q = np.linspace(-1, 1, 14)
        parts.append(kit.tube("roll", np.stack([x + math.cos(turn) * long / 2 * q, y + math.sin(turn) * long / 2 * q, 0 * q + z], 1), r * (1 - 0.12 * q**6) * (1 + 0.05 * np.sin(q * 7 + x * 9)), hide, seg=18))
    for y in (-0.12, 0.12):
        a = np.linspace(0, math.pi, 16)
        parts.append(kit.tube("lashing", np.stack([-0.28 + 0.32 * np.cos(a), 0 * a + y, 0.2 + 0.44 * np.sin(a) ** 0.8], 1), 0.012, rope, seg=6))
    return parts


def anchor(iron, wooden):
    """Lying flat: an iron shank with two flukes, a ring, and a wooden stock."""
    a = np.linspace(-1.15, 1.15, 26)
    arms = np.stack([0.75 - 0.62 * np.cos(a) - 0.13, 0.62 * np.sin(a), 0 * a + 0.05], 1) * [-1, 1, 1]
    parts = [kit.tube("shank", [(0, 0, 0.05), (0.6, 0, 0.055), (1.15, 0, 0.06)], [0.04, 0.032, 0.026], iron, seg=8), kit.tube("arms", arms, 0.036 * (1 - 0.45 * np.abs(a) / 1.15), iron)]
    for i, j in ((0, 2), (-1, -3)):
        way = math.atan2(*(arms[i] - arms[j])[1::-1])
        parts.append(kit.blocks("fluke", [(*arms[i][:2], 0.03, 0.16, 0.13, 0.03, way)], iron, 0.012))
    a = np.linspace(0, 2 * math.pi, 25)
    parts.append(kit.tube("ring", np.stack([1.24 + 0.1 * np.cos(a), 0.1 * np.sin(a), 0 * a + 0.06], 1), 0.014, iron))
    parts.append(kit.tube("stock", [(1.02, -0.42, 0.09), (1.02, 0, 0.1), (1.02, 0.42, 0.09)], [0.03, 0.045, 0.03], wooden))
    return parts


def rope(mat, r=0.2, turns=4):
    """A coil lying on the ground."""
    a = np.linspace(0, turns * 2 * math.pi, turns * 26)
    q = a / a[-1]
    R = r * (0.55 + 0.45 * q) * (1 + 0.03 * np.sin(3.3 * a))
    return [kit.tube("rope", np.stack([R * np.cos(a), R * np.sin(a), 0.03 + 0.05 * np.abs(np.sin(a * 0.37))], 1), 0.02, mat, seg=8)]


def barrel(wooden, iron, h=0.62, r=0.24):
    parts = [kit.lathe("staves", [(0, 0.02), (r * 0.86, 0.02), (r * 0.98, h * 0.3), (r, h * 0.5), (r * 0.98, h * 0.7), (r * 0.86, h), (r * 0.78, h), (r * 0.76, h * 0.93), (0, h * 0.93)], wooden, seg=22)]
    a = np.linspace(0, 2 * math.pi, 41)
    for z, k in ((0.1, 0.92), (0.3, 1.0), (0.7, 1.0), (0.9, 0.92)):
        parts.append(kit.tube("hoop", np.stack([r * k * np.cos(a), r * k * np.sin(a), 0 * a + h * z], 1), 0.011, iron, seg=6))
    return parts


def chest(wooden, iron, w=0.95, d=0.5, h=0.4):
    """A sea chest with a rounded lid and iron straps."""
    a = np.linspace(0, math.pi, 17)
    n = len(a)
    lid = np.concatenate([np.stack([0 * a + x, -d / 2 * np.cos(a), h + 0.16 * np.sin(a)], 1) for x in (-w / 2, w / 2)])
    F = [[i, i + 1, n + i + 1, n + i] for i in range(n - 1)] + [list(range(n))[::-1], list(range(n, 2 * n))]
    parts = [kit.blocks("box", [(0, 0, 0, w, d, h)], wooden, 0.012), kit.mesh("lid", lid, F, wooden)]
    for x in (-w * 0.36, 0, w * 0.36):
        parts.append(kit.tube("strap", np.stack([0 * a + x, -(d / 2 + 0.006) * np.cos(a), h + 0.168 * np.sin(a)], 1), 0.016, iron, seg=6))
        parts.append(kit.blocks("strap", [(x, 0, 0.02, 0.045, d + 0.02, h)], iron, 0.004))
    parts.append(kit.blocks("lock", [(0, -d / 2 - 0.012, h - 0.13, 0.12, 0.03, 0.15)], iron, 0.008))
    return parts


def cauldron(iron, r=0.3):
    a = np.linspace(0, math.pi, 21)
    pot = kit.lathe("pot", [(0, 0.05), (r * 0.6, 0.08), (r * 0.95, 0.2), (r, 0.32), (r * 0.86, 0.44), (r * 0.94, 0.5), (r * 0.88, 0.5), (r * 0.8, 0.43), (r * 0.9, 0.3), (0, 0.24)], iron, seg=36)
    feet = [kit.tube("foot", [(0.16 * math.cos(q), 0.16 * math.sin(q), 0.1), (0.22 * math.cos(q), 0.22 * math.sin(q), 0.0)], [0.03, 0.018], iron) for q in (0.4, 2.5, 4.6)]
    return [pot, *feet, kit.tube("bail", np.stack([r * 0.92 * np.cos(a), -0.24 * np.sin(a), 0.49 + 0.06 * np.sin(a)], 1), 0.012, iron, seg=6)]


def drinking_horn(horn, trim):
    """Lying on its side."""
    t = np.linspace(0, 1, 28)
    P = np.stack([0.42 * np.cos(2.2 * t), 0.42 * np.sin(2.2 * t), 0.07 - 0.045 * t], 1)
    parts = [kit.tube("horn", P, 0.068 * (1 - t) ** 0.8 + 0.008, horn, seg=16)]
    for i, r in ((0, 0.072), (2, 0.069), (20, 0.03)):
        parts.append(kit.tube("band", P[i : i + 2], r, trim, seg=16))
    return parts


# ── stones ───────────────────────────────────────────────────────────────────
# Runes as strokes in a box two wide and four high.
RUNES = {
    "f": ((0, 0, 0, 4), (0, 2.6, 1.6, 4), (0, 1.5, 1.6, 2.9)),
    "u": ((0, 0, 0, 4), (0, 4, 1.6, 2.8), (1.6, 2.8, 1.6, 0)),
    "th": ((0, 0, 0, 4), (0, 3.1, 1.3, 2.2), (1.3, 2.2, 0, 1.3)),
    "a": ((0, 0, 0, 4), (0, 4, 1.5, 3), (0, 2.7, 1.5, 1.7)),
    "r": ((0, 0, 0, 4), (0, 4, 1.4, 3), (1.4, 3, 0, 2), (0, 2, 1.5, 0)),
    "k": ((1.4, 3.4, 0.2, 2), (0.2, 2, 1.4, 0.6)),
    "g": ((0, 0, 1.7, 4), (1.7, 0, 0, 4)),
    "w": ((0, 0, 0, 4), (0, 4, 1.3, 3.1), (1.3, 3.1, 0, 2.2)),
    "h": ((0, 0, 0, 4), (1.6, 0, 1.6, 4), (0, 2.6, 1.6, 1.5)),
    "n": ((0.8, 0, 0.8, 4), (0, 2.6, 1.6, 1.4)),
    "i": ((0.8, 0, 0.8, 4),),
    "t": ((0.8, 0, 0.8, 4), (0, 3, 0.8, 4), (1.6, 3, 0.8, 4)),
    "z": ((0.8, 0, 0.8, 4), (0, 4, 0.8, 2.6), (1.6, 4, 0.8, 2.6)),
    "b": ((0, 0, 0, 4), (0, 4, 1.2, 3), (1.2, 3, 0, 2), (0, 2, 1.2, 1), (1.2, 1, 0, 0)),
    "m": ((0, 0, 0, 4), (1.8, 0, 1.8, 4), (0, 4, 1.8, 2.5), (1.8, 4, 0, 2.5)),
    "l": ((0.3, 0, 0.3, 4), (0.3, 4, 1.4, 2.9)),
    "o": ((0, 0, 1.6, 2.2), (1.6, 0, 0, 2.2), (0, 2.2, 0.8, 3.4), (1.6, 2.2, 0.8, 3.4)),
    "d": ((0, 0, 0, 4), (1.8, 0, 1.8, 4), (0, 0.4, 1.8, 3.6), (1.8, 0.4, 0, 3.6)),
}


def menhir(rock, light, text, h=1.2, w=0.24, seed=1, k=0.042, voxel=0.014):
    """A standing stone, carved on the side that faces -Y."""

    def field(p):
        x, y, z = p[..., 0], p[..., 1], p[..., 2]
        t = np.clip(z / h, 0, 1)
        d = box(p * np.array([1, 1, 1], np.float32), (0, 0, h / 2 - 0.1), (w, w * 0.46, h / 2 + 0.1), 0.05)
        d = d + 0.05 * w / 0.24 * t
        d = np.maximum(d, (0.62 * (x + 0.05 * (seed % 3 - 1)) + z - h * 0.93) * 0.8)
        d = np.maximum(d, (-0.9 * x + z - h * 0.97) * 0.72)
        rough = fbm(x + 7 * seed + 0.6 * y, z + 0.8 * y, 3.0, 4, seed) - 0.5
        return d + 0.055 * rough * (0.35 + 0.65 * smooth(-w * 0.35, 0.0, y))

    stone_mesh = carve("menhir", field, ((-w - 0.1, -w * 0.6 - 0.1, -0.2), (w + 0.1, w * 0.6 + 0.1, h + 0.1)), voxel, rock)
    P, F, base = [], [], 0
    for i, rune in enumerate(text):
        for x0, y0, x1, y1 in RUNES[rune]:
            z = h * 0.8 - 4.8 * k * (i + 1)
            pts = np.array([[(x0 - 0.8) * k, -w * 0.46 + 0.012, z + y0 * k], [(x1 - 0.8) * k, -w * 0.46 + 0.012, z + y1 * k]])
            v, f = kit.tube_arrays(pts, np.array([k / 3, k / 3]), 6)
            P.append(v)
            F.append(f + base)
            base += len(v)
    return [stone_mesh, kit.mesh("runes", np.concatenate(P), np.concatenate(F), light)]
