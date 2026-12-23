"""What the battlefields share: the ground the armies stand on, and the ways to put things on it."""
import math

import numpy as np

import kit
import sculpt
from kit import Mat, fbm, smooth


def around(x, y):
    """Below 0 on the ground the armies share, then the distance from it."""
    dx, dy = np.abs(np.asarray(x, float)) - 5.0, np.abs(np.asarray(y, float)) - 2.75
    return np.hypot(np.maximum(dx, 0), np.maximum(dy, 0)) + np.minimum(np.maximum(dx, dy), 0)


def wild(x, y):
    """0 on the trodden field, 1 where the forest floor begins."""
    return smooth(0.35, 1.5, around(x, y) + 1.5 * (fbm(x, y, 0.7, 4, 17) - 0.5))


def glowing(name, color, seen, cast):
    """Something that burns: `seen` is how bright it looks, `cast` how much light it throws."""
    m = Mat(name)
    ray = m.node("ShaderNodeLightPath").outputs["Is Camera Ray"]
    e = m.node("ShaderNodeEmission", None, Color=color, Strength=m.mix(ray, cast, seen))
    m.nt.links.new(e.outputs[0], m.out.inputs[0])
    return m.mask("glow").mat


def paint(name, one, two, swirl=14.0, parts=4.0):
    """Shield paint in turning segments, worn down to the boards."""
    m = Mat(name)
    at = m.node("ShaderNodeSeparateXYZ")
    m.put(at.inputs[0], m.node("ShaderNodeTexCoord").outputs["Object"])
    x, y = at.outputs[0], at.outputs[1]
    r = m.math("SQRT", m.math("ADD", m.math("MULTIPLY", x, x), m.math("MULTIPLY", y, y)))
    wave = m.math("SINE", m.math("ADD", m.math("MULTIPLY", m.math("ARCTAN2", y, x), parts), m.math("MULTIPLY", r, swirl)))
    col = m.mix(m.ramp(wave, [(0.48, 0.0), (0.52, 1.0)]), one, two)
    col = m.mix(m.ramp(m.noise(7, 6, 0.7), [(0.46, 0.0), (0.64, 0.9)]), col, "#3a2e20")
    m.principled(col, 0.8, normal=m.bump(m.noise(60, 3), 0.2, 0.01))
    return m.mat


class Land:
    """Things stand on `ground(x, y)`, the height of the land."""

    def __init__(self, ground):
        self.ground = ground

    def height(self, x, y):
        return float(self.ground(np.array(x, float), np.array(y, float)))

    def sow(self, name, col, n, density, scale=(0.7, 1.3), sink=0.0, bounds=(-16, 16, -6.4, 8.8)):
        x, y = kit.sample(n, density, bounds)
        return kit.scatter(name, col, np.stack([x, y, self.ground(x, y) - sink], 1), scale=kit.rng.uniform(*scale, len(x)))

    def put(self, parts, x, y, scale=1.0, yaw=0.0, pitch=0.0, roll=0.0, lift=0.0):
        sculpt.place(parts, (x, y, self.height(x, y) + lift), scale, yaw, pitch, roll)

    def strew(self, name, mat, n, density, size, squash=0.55, bounds=(-15, 15, -6.4, 8), lift=0.015):
        """Leaves, straw or needles lying flat."""
        x, y = kit.sample(n, density, bounds)
        return kit.foliage(np.column_stack([x, y, self.ground(x, y) + lift]), np.tile([0.0, 0.0, 1.0], (len(x), 1)), size, mat, name, squash=squash)

    def place_stones(self, name, col, at):
        """Boulders at (x, y, radius)."""
        kit.scatter(name, col, [(x, y, self.height(x, y) + 0.1 * r) for x, y, r in at], scale=[r for *_, r in at])

    def flame(self, x, y, z, size, power=22):
        """A fire: light in the picture, and a place for the renderer's live flame. `z` is above the ground."""
        z += self.height(x, y)
        kit.light(x, y, z + 0.38, (1.0, 0.45, 0.15), power, 0.14)
        kit.FIRES.append([round(x, 3), round(y, 3), round(z, 3), size])

    def root(self, mat, x, y, heading, length, r, seed, depth=2):
        """A root that creeps over the ground and forks."""
        own = np.random.default_rng(seed)
        n = max(8, int(length * 9))
        a, P = math.radians(heading), []
        for _ in range(n):
            P.append((x, y))
            a += own.normal(0, 0.2)
            x, y = x + math.cos(a) * length / n, y + math.sin(a) * length / n
        P, t = np.array(P), np.linspace(0, 1, n)
        radii = r * (1 - t) ** 0.7 * (1 + 0.14 * own.normal(0, 1, n)) + 0.006
        z = self.ground(P[:, 0], P[:, 1]) + radii * (0.4 + 0.5 * np.sin(t * 9 + seed) * (t < 0.8)) - 0.35 * radii[0] * t**3
        kit.tube("root", np.column_stack([P, z]), radii, mat, seg=9)
        if depth:
            for k in (0.3, 0.52, 0.72):
                i = int(k * n)
                way = math.degrees(math.atan2(*(P[min(i + 1, n - 1)] - P[i - 1])[::-1]))
                self.root(mat, *P[i], way + own.choice([-1, 1]) * own.uniform(25, 60), length * (1 - k) * own.uniform(0.6, 0.95), radii[i] * 0.7, seed * 7 + i, depth - 1)

    def bole(self, mat, x, y, r, tall, seed):
        """The foot of a great tree, its roots all around."""
        t = np.linspace(0, 1, 12)
        kit.tube("bole", np.column_stack([np.full(12, x), y + 0.4 * t, self.height(x, y) - 0.2 + tall * t]), r * (1 + 0.9 * np.exp(-t * 9)) * (1 + kit.rng.normal(0, 0.03, 12)), mat, seg=26)
        for i in range(6):
            a = 60 * i + kit.rng.uniform(-18, 18)
            self.root(mat, x + r * math.cos(math.radians(a)), y + r * math.sin(math.radians(a)), a, kit.rng.uniform(1.6, 3.2), 0.17, seed + i)
