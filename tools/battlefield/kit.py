"""Building blocks for the battlefield: meshes, materials, scattering, plants and props.

Blender space: X right, Y away from the player (the opponent's side), Z up. One unit is one renderer unit, so a card is
1.6 x 2.21 and the field around the cards is at Z = 0. The renderer reads (x, y, z) here as (x, z, -y).
"""
import math

import bmesh
import bpy
import numpy as np
from mathutils import Euler, Matrix, Vector

PITCH, ROW = 1.95, 1.5  # distance between lanes, and of a row from the middle; mirrored in packages/renderer/src/arena/camera.ts
HOLLOW_W, HOLLOW_H = 1.78, 2.38  # a little more than a card
DEPTH = 0.06
GROUND = 0.0  # height of the terrain around the hollows
rng = np.random.default_rng(7)


# ── noise ────────────────────────────────────────────────────────────────────
def _value(x, y, seed):
    xi, yi = np.floor(x).astype(np.int64), np.floor(y).astype(np.int64)
    u, v = x - xi, y - yi
    u, v = u * u * (3 - 2 * u), v * v * (3 - 2 * v)

    def h(a, b):
        n = (a * 374761393 + b * 668265263 + seed * 1442695041) & 0xFFFFFFFF
        n = ((n ^ (n >> 13)) * 1274126177) & 0xFFFFFFFF
        return ((n ^ (n >> 16)) & 0xFFFF) / 65535.0

    return (h(xi, yi) * (1 - u) + h(xi + 1, yi) * u) * (1 - v) + (h(xi, yi + 1) * (1 - u) + h(xi + 1, yi + 1) * u) * v


def fbm(x, y, scale=1.0, octaves=4, seed=0):
    """Fractal noise in 0..1."""
    x, y = np.asarray(x, float) * scale, np.asarray(y, float) * scale
    total, amp, norm = 0, 1.0, 0
    for o in range(octaves):
        total = total + amp * _value(x + 17.3 * o, y - 9.1 * o, seed + o)
        norm += amp
        amp *= 0.5
        x, y = x * 2.03, y * 2.03
    return total / norm


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


# ── objects ──────────────────────────────────────────────────────────────────


def link(ob, col=None):
    (col or bpy.context.scene.collection).objects.link(ob)
    return ob


def mesh(name, verts, faces, mat=None, col=None, smooth_shade=False, attrs=None):
    me = bpy.data.meshes.new(name)
    verts = np.asarray(verts, dtype=np.float32).reshape(-1, 3)
    if isinstance(faces, np.ndarray) and len(faces):
        k = faces.shape[1]
        me.vertices.add(len(verts))
        me.vertices.foreach_set("co", verts.ravel())
        me.loops.add(faces.size)
        me.loops.foreach_set("vertex_index", faces.astype(np.int32).ravel())
        me.polygons.add(len(faces))
        me.polygons.foreach_set("loop_start", np.arange(0, faces.size, k, dtype=np.int32))
    else:
        me.from_pydata(verts.tolist(), [], [list(f) for f in faces])
    for key, values in (attrs or {}).items():
        a = me.attributes.new(key, "FLOAT", "POINT")
        a.data.foreach_set("value", np.asarray(values, dtype=np.float32))
    me.update(calc_edges=True)
    if smooth_shade and len(me.polygons):
        me.polygons.foreach_set("use_smooth", np.ones(len(me.polygons), dtype=bool))
    if mat:
        me.materials.append(mat)
    return link(bpy.data.objects.new(name, me), col)


def bevel(ob, width=0.02, segments=2, angle=40):
    m = ob.modifiers.new("bevel", "BEVEL")
    m.width, m.segments, m.limit_method, m.angle_limit = width, segments, "ANGLE", math.radians(angle)
    m.harden_normals = True
    ob.data.polygons.foreach_set("use_smooth", np.ones(len(ob.data.polygons), dtype=bool))
    return ob


CUBE = np.array([[-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1], [-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]]) / 2
CUBE_F = np.array([[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]])


def rot2(p, a):
    c, s = math.cos(a), math.sin(a)
    p = np.array(p, float)
    x, y = p[..., 0].copy(), p[..., 1].copy()
    p[..., 0], p[..., 1] = c * x - s * y, s * x + c * y
    return p


def blocks(name, items, mat, bev=0.02, jitter=0.0, col=None, seg=2):
    """Many beveled boxes in one mesh. Each item is (x, y, z_bottom, width, depth, height[, angle]); each gets a random `tint`."""
    V, F, T = [], [], []
    for i, it in enumerate(items):
        x, y, z, w, d, h, *a = it
        v = CUBE * [w, d, h]
        if jitter:
            v = v + rng.uniform(-jitter, jitter, v.shape) * [1, 1, 0.6]
        v = rot2(v, a[0] if a else 0) + [x, y, z + h / 2]
        V.append(v)
        F.append(CUBE_F + 8 * i)
        T.append(np.full(8, rng.random()))
    ob = mesh(name, np.concatenate(V), np.concatenate(F), mat, col, attrs={"tint": np.concatenate(T)})
    return bevel(ob, bev, seg) if bev else ob


def lathe(name, profile, mat, at=(0, 0, 0), seg=40, col=None, flute=0, flute_depth=0.0):
    """Spin a [(radius, z)] profile around the vertical axis."""
    n = len(profile)
    ang = np.linspace(0, 2 * math.pi, seg, endpoint=False)
    V = []
    for r, z in profile:
        rr = r * (1 - flute_depth * (0.5 + 0.5 * np.cos(ang * flute))) if flute else np.full(seg, r)
        V.append(np.stack([rr * np.cos(ang), rr * np.sin(ang), np.full(seg, z)], 1))
    F = [[i * seg + j, i * seg + (j + 1) % seg, (i + 1) * seg + (j + 1) % seg, (i + 1) * seg + j] for i in range(n - 1) for j in range(seg)]
    ob = mesh(name, np.concatenate(V) + np.array(at), np.array(F), mat, col, True)
    ob.modifiers.new("sharp", "EDGE_SPLIT").split_angle = math.radians(38)
    return ob


def tube(name, pts, radii, mat, col=None, seg=8, attrs=False):
    """A round limb along a polyline: trunks, roots, ropes, tusks."""
    pts = np.asarray(pts, float)
    radii = np.broadcast_to(np.asarray(radii, float), (len(pts),))
    V, F = tube_arrays(pts, radii, seg)
    return mesh(name, V, F, mat, col, True)


def tube_arrays(pts, radii, seg=8):
    V = []
    for i, p in enumerate(pts):
        t = pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]
        t = t / (np.linalg.norm(t) + 1e-9)
        up = np.array([0, 0, 1.0]) if abs(t[2]) < 0.9 else np.array([1.0, 0, 0])
        a = np.cross(t, up)
        a /= np.linalg.norm(a)
        b = np.cross(t, a)
        ang = np.linspace(0, 2 * math.pi, seg, endpoint=False)
        V.append(p + radii[i] * (np.outer(np.cos(ang), a) + np.outer(np.sin(ang), b)))
    F = [[i * seg + j, (i + 1) * seg + j, (i + 1) * seg + (j + 1) % seg, i * seg + (j + 1) % seg] for i in range(len(pts) - 1) for j in range(seg)]
    return np.concatenate(V), np.array(F)


def terrain(name, mat, height, bounds=(-17, 15, -11, 9), step=0.06, attrs=None):
    """A heightfield z = height(x, y); `attrs` are more functions of x and y the material can read."""
    x0, x1, y0, y1 = bounds
    xs, ys = np.arange(x0, x1, step), np.arange(y0, y1, step)
    X, Y = np.meshgrid(xs, ys)
    Z = height(X, Y)
    nx, ny = len(xs), len(ys)
    i = (np.arange(ny - 1)[:, None] * nx + np.arange(nx - 1)[None, :]).ravel()
    F = np.stack([i, i + 1, i + nx + 1, i + nx], 1)
    return mesh(name, np.stack([X, Y, Z], -1).reshape(-1, 3), F, mat, None, True, {k: f(X, Y).ravel() for k, f in (attrs or {}).items()})


# ── instancing ───────────────────────────────────────────────────────────────
def source(name):
    """A collection of variants to scatter; not rendered itself."""
    col = bpy.data.collections.new(name)
    bpy.context.scene.collection.children.link(col)
    bpy.context.view_layer.layer_collection.children[name].exclude = True
    return col


def source_of(name, make):
    """A collection made the first time it is asked for."""
    return bpy.data.collections.get(name) or make()


def scatter(name, col, pos, rot=None, scale=1.0, index=None):
    """Instance the objects of `col` on points."""
    pos = np.asarray(pos, float).reshape(-1, 3)
    n = len(pos)
    if not n:
        return None
    if rot is None:
        rot = np.stack([np.zeros(n), np.zeros(n), rng.uniform(0, 2 * math.pi, n)], 1)
    scale = np.broadcast_to(np.asarray(scale, float), (n,))
    index = rng.integers(0, max(1, len(col.objects)), n) if index is None else np.broadcast_to(index, (n,))
    me = bpy.data.meshes.new(name)
    me.vertices.add(n)
    me.vertices.foreach_set("co", pos.astype(np.float32).ravel())
    me.attributes.new("rot", "FLOAT_VECTOR", "POINT").data.foreach_set("vector", np.asarray(rot, np.float32).ravel())
    me.attributes.new("scl", "FLOAT", "POINT").data.foreach_set("value", scale.astype(np.float32))
    me.attributes.new("idx", "INT", "POINT").data.foreach_set("value", index.astype(np.int32))
    ob = link(bpy.data.objects.new(name, me))
    ng = bpy.data.node_groups.new(name, "GeometryNodeTree")
    ng.interface.new_socket("Geometry", in_out="INPUT", socket_type="NodeSocketGeometry")
    ng.interface.new_socket("Geometry", in_out="OUTPUT", socket_type="NodeSocketGeometry")
    N, L = ng.nodes, ng.links
    gi, go = N.new("NodeGroupInput"), N.new("NodeGroupOutput")
    iop, ci = N.new("GeometryNodeInstanceOnPoints"), N.new("GeometryNodeCollectionInfo")
    ci.inputs[0].default_value = col
    ci.inputs["Separate Children"].default_value = True
    ci.inputs["Reset Children"].default_value = True

    def attr(key, kind):
        a = N.new("GeometryNodeInputNamedAttribute")
        a.data_type = kind
        a.inputs[0].default_value = key
        return next(s for s in a.outputs if s.enabled and s.name == "Attribute")

    iop.inputs["Pick Instance"].default_value = True
    L.new(gi.outputs[0], iop.inputs["Points"])
    L.new(ci.outputs[0], iop.inputs["Instance"])
    L.new(attr("idx", "INT"), iop.inputs["Instance Index"])
    L.new(attr("rot", "FLOAT_VECTOR"), iop.inputs["Rotation"])
    L.new(attr("scl", "FLOAT"), iop.inputs["Scale"])
    L.new(iop.outputs[0], go.inputs[0])
    ob.modifiers.new("scatter", "NODES").node_group = ng
    return ob


def scatter_real(name, pos, r, mat):
    """A few coins as one mesh."""
    prof = [(0, 0), (r, 0), (r, r * 0.22), (0, r * 0.26)]
    ang = np.linspace(0, 2 * math.pi, 14, endpoint=False)
    V, F = [], []
    for k, p in enumerate(pos):
        tilt = Euler((rng.normal(0, 0.25), rng.normal(0, 0.25), 0)).to_matrix()
        ring = np.array([[q * math.cos(a), q * math.sin(a), z] for q, z in prof for a in ang]) @ np.array(tilt).T
        V.append(ring + np.array(p))
        base = 56 * k
        F += [[base + i * 14 + j, base + i * 14 + (j + 1) % 14, base + (i + 1) * 14 + (j + 1) % 14, base + (i + 1) * 14 + j] for i in range(3) for j in range(14)]
    return mesh(name, np.concatenate(V), np.array(F), mat, None, True)


def rim(x, y):
    """Distance to the soft outline of the nearest of the ten hollows the cards lie in, negative inside."""
    x, y = np.asarray(x, float), np.asarray(y, float)
    lane = np.clip(np.round(x / PITCH), -2, 2) * PITCH
    dx, dy = np.abs(x - lane) - HOLLOW_W / 2 + 0.34, np.abs(np.abs(y) - ROW) - HOLLOW_H / 2 + 0.34
    d = np.hypot(np.maximum(dx, 0), np.maximum(dy, 0)) + np.minimum(np.maximum(dx, dy), 0) - 0.34
    return d + 0.16 * (fbm(x, y, 2.2, 3, 71) - 0.5)


def hollow(x, y):
    """Depth of the hollows: 0 on the field, 1 on their floor."""
    return smooth(0.04, -0.1, rim(x, y))


def sample(n, density, bounds=(-13, 10, -8, 6)):
    """Random ground points kept with probability density(x, y)."""
    x, y = rng.uniform(bounds[0], bounds[1], n), rng.uniform(bounds[2], bounds[3], n)
    keep = rng.random(n) < density(x, y)
    return x[keep], y[keep]


# ── materials ────────────────────────────────────────────────────────────────
def srgb(h):
    h = h.lstrip("#")
    c = [int(h[i : i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in c) + (1.0,)


class Mat:
    """A small shorthand for shader node graphs. Values can be numbers, '#hex' colours or sockets."""

    def __init__(self, name):
        self.mat = bpy.data.materials.new(name)
        self.mat.use_nodes = True
        self.nt = self.mat.node_tree
        self.nt.nodes.clear()
        self.out = self.nt.nodes.new("ShaderNodeOutputMaterial")

    def put(self, socket, value):
        if value is None:
            return
        if isinstance(value, bpy.types.NodeSocket):
            self.nt.links.new(value, socket)
        elif isinstance(value, str):
            socket.default_value = srgb(value)
        elif socket.type == "RGBA" and isinstance(value, (int, float)):
            socket.default_value = (value, value, value, 1)
        else:
            socket.default_value = value

    def node(self, kind, props=None, **inputs):
        n = self.nt.nodes.new(kind)
        for k, v in (props or {}).items():
            setattr(n, k, v)
        for k, v in inputs.items():
            self.put(n.inputs[k.replace("_", " ")], v)
        return n

    @property
    def pos(self):
        return self.node("ShaderNodeNewGeometry").outputs["Position"]

    @property
    def up(self):
        n = self.node("ShaderNodeSeparateXYZ")
        self.put(n.inputs[0], self.node("ShaderNodeNewGeometry").outputs["Normal"])
        return n.outputs[2]

    @property
    def height(self):
        n = self.node("ShaderNodeSeparateXYZ")
        self.put(n.inputs[0], self.pos)
        return n.outputs[2]

    @property
    def random(self):
        return self.node("ShaderNodeObjectInfo").outputs["Random"]

    def attr(self, name):
        return self.node("ShaderNodeAttribute", {"attribute_name": name}).outputs["Fac"]

    def math(self, op, a, b=None, clamp=False):
        n = self.nt.nodes.new("ShaderNodeMath")
        n.operation, n.use_clamp = op, clamp
        self.put(n.inputs[0], a)
        self.put(n.inputs[1], b)
        return n.outputs[0]

    def noise(self, scale, detail=5, rough=0.55, vec=None, dist=0.0):
        return self.node("ShaderNodeTexNoise", None, Vector=vec or self.pos, Scale=scale, Detail=detail, Roughness=rough, Distortion=dist).outputs[0]

    def cracks(self, scale, vec=None, width=0.05):
        """1 on the borders of voronoi cells."""
        v = self.node("ShaderNodeTexVoronoi", {"feature": "DISTANCE_TO_EDGE"}, Vector=vec or self.warp(0.35, 2.0), Scale=scale).outputs[0]
        return self.ramp(v, [(0, 1.0), (width, 0.0)])

    def warp(self, amount, scale):
        n = self.node("ShaderNodeTexNoise", None, Vector=self.pos, Scale=scale, Detail=4.0)
        s = self.node("ShaderNodeVectorMath", {"operation": "SCALE"})
        self.put(s.inputs[0], n.outputs[1])
        s.inputs["Scale"].default_value = amount
        a = self.node("ShaderNodeVectorMath", {"operation": "ADD"})
        self.put(a.inputs[0], self.pos)
        self.put(a.inputs[1], s.outputs[0])
        return a.outputs[0]

    def ramp(self, fac, stops, mode="LINEAR"):
        """Colour ramp; numeric stops give a grey value."""
        n = self.nt.nodes.new("ShaderNodeValToRGB")
        n.color_ramp.interpolation = mode
        els = n.color_ramp.elements
        while len(els) < len(stops):
            els.new(1.0)
        for e, (p, c) in zip(els, stops):
            e.position = p
            e.color = srgb(c) if isinstance(c, str) else (c, c, c, 1)
        self.put(n.inputs[0], fac)
        return n.outputs[0]

    def mix(self, fac, a, b, blend="MIX"):
        n = self.nt.nodes.new("ShaderNodeMix")
        n.data_type, n.blend_type = "RGBA", blend
        self.put(n.inputs[0], fac)
        self.put(n.inputs[6], a)
        self.put(n.inputs[7], b)
        return n.outputs[2]

    def ao(self, distance=0.15):
        """0 in creases, 1 in the open."""
        return self.node("ShaderNodeAmbientOcclusion", {"samples": 6}, Distance=distance).outputs["AO"]

    def bump(self, height, strength=0.4, distance=0.02, normal=None):
        return self.node("ShaderNodeBump", None, Height=height, Strength=strength, Distance=distance, Normal=normal).outputs[0]

    def principled(self, color, rough=0.7, metal=0.0, normal=None, **extra):
        n = self.node("ShaderNodeBsdfPrincipled", None, Base_Color=color, Roughness=rough, Metallic=metal, Normal=normal)
        for k, v in extra.items():
            self.put(n.inputs[k.replace("_", " ")], v)
        self.nt.links.new(n.outputs[0], self.out.inputs[0])
        return n

    def mask(self, name, value=1.0, socket="Value"):
        """Write a mask pass (water, glow, sway) the renderer animates."""
        n = self.nt.nodes.new("ShaderNodeOutputAOV")
        setattr(n, "aov_name" if hasattr(n, "aov_name") else "name", name)  # renamed in Blender 4.2
        self.put(n.inputs[socket], value)
        return self


def stone(name, dark, mid, light, moss=None, moss_amount=0.5, rough=0.8, scale=1.0, bump=0.5, crack=0.35, wet=0.0, snow=None, sheen=0.5):
    """Weathered masonry: per-block tint, mottling, cracks, dirt in the creases and moss or snow on top."""
    m = Mat(name)
    tint = m.attr("tint")
    shift = m.node("ShaderNodeVectorMath", {"operation": "ADD"})
    m.put(shift.inputs[0], m.pos)
    s = m.node("ShaderNodeCombineXYZ")
    for k in range(3):
        m.put(s.inputs[k], m.math("MULTIPLY", tint, 31.0 + 17 * k))
    m.put(shift.inputs[1], s.outputs[0])
    vec = shift.outputs[0]
    big, fine = m.noise(2.2 * scale, 6, 0.6, vec), m.noise(26 * scale, 6, 0.7, vec)
    col = m.ramp(big, [(0.28, dark), (0.5, mid), (0.75, light)])
    col = m.mix(0.55, col, m.ramp(fine, [(0.3, 0.32), (0.7, 0.85)]), "OVERLAY")
    col = m.mix(1.0, col, m.ramp(tint, [(0, 0.72), (1, 1.12)]), "MULTIPLY")
    lines = m.math("MULTIPLY", m.cracks(1.1 * scale, width=0.02), m.ramp(m.noise(0.9, 2), [(0.5, 0.0), (0.62, 1.0)]))
    col = m.mix(m.math("MULTIPLY", lines, crack), col, "#0b0907")
    ao = m.ao(0.16)
    col = m.mix(m.ramp(ao, [(0.35, 0.8), (0.85, 0.0)]), col, dark, "MULTIPLY")
    r = m.math("ADD", m.math("MULTIPLY", fine, 0.25), rough - 0.12)
    if wet:
        r = m.mix(m.ramp(m.noise(0.7, 3), [(0.42, 0.0), (0.6, wet)]), r, "#1c1c1c")
    if moss:
        grow = m.math("MULTIPLY", m.ramp(m.noise(1.6, 6, 0.65), [(0.62 - 0.3 * moss_amount, 0.0), (0.74 - 0.2 * moss_amount, 1.0)]), m.ramp(m.up, [(0.2, 0.25), (0.8, 1.0)]))
        grow = m.math("MAXIMUM", grow, m.math("MULTIPLY", m.ramp(ao, [(0.4, 0.9), (0.8, 0.0)]), moss_amount))
        col = m.mix(grow, col, m.mix(m.noise(40, 3), moss, "#0d1206", "MULTIPLY"))
    if snow:
        lay = m.math("MULTIPLY", m.ramp(m.up, [(0.55, 0.0), (0.85, 1.0)]), m.ramp(m.noise(1.3, 5, 0.6), [(0.42, 0.0), (0.56, 1.0)]))
        col = m.mix(lay, col, snow)
    h = m.math("ADD", m.math("MULTIPLY", big, 0.7), m.math("MULTIPLY", fine, 0.3))
    h = m.math("SUBTRACT", h, m.math("MULTIPLY", lines, 0.8))
    m.principled(col, r, normal=m.bump(h, bump, 0.03), Specular_IOR_Level=sheen)
    return m.mat


def metal(name, base, dark, rough=0.3, patina=None, scale=1.0):
    m = Mat(name)
    n = m.noise(9 * scale, 6, 0.65)
    col = m.mix(m.ramp(m.ao(0.06), [(0.35, 1.0), (0.85, 0.0)]), m.ramp(n, [(0.3, dark), (0.6, base)]), dark)
    if patina:
        col = m.mix(m.ramp(m.noise(3.4, 6, 0.7), [(0.52, 0.0), (0.68, 0.8)]), col, patina)
    m.principled(col, m.math("ADD", m.math("MULTIPLY", n, 0.35), rough - 0.12), 1.0, m.bump(m.noise(38 * scale, 4), 0.12, 0.01))
    return m.mat


def wood(name, dark, light, rough=0.7, axis="X", scale=1.0, snow=None):
    m = Mat(name)
    mp = m.node("ShaderNodeMapping")
    m.put(mp.inputs[0], m.pos)
    k = {"X": (0.6, 9, 9), "Y": (9, 0.6, 9), "Z": (9, 9, 0.6)}[axis]
    mp.inputs["Scale"].default_value = tuple(v * scale for v in k)
    g = m.noise(2.0, 7, 0.65, mp.outputs[0], 1.2)
    col = m.mix(1.0, m.ramp(g, [(0.3, dark), (0.68, light)]), m.ramp(m.attr("tint"), [(0, 0.7), (1, 1.15)]), "MULTIPLY")
    col = m.mix(m.ramp(m.ao(0.1), [(0.3, 0.8), (0.85, 0.0)]), col, "#070403")
    if snow:
        col = m.mix(m.math("MULTIPLY", m.ramp(m.up, [(0.6, 0.0), (0.85, 1.0)]), m.ramp(m.noise(1.4, 4), [(0.4, 0.0), (0.52, 1.0)])), col, snow)
    m.principled(col, rough, normal=m.bump(g, 0.5, 0.02))
    return m.mat


def leaf(name, dark, light, rough=0.55, glow=0.35, patches=0.35, sway=1.0):
    """Foliage: colour varies per plant and in broad patches, light passes through, and the wind moves it by `sway`."""
    m = Mat(name)
    f = m.math("ADD", m.math("MULTIPLY", m.random, 0.45), m.math("MULTIPLY", m.noise(patches, 4), 0.75))
    col = m.ramp(f, [(0.32, dark), (0.82, light)])
    p = m.principled(col, rough, Specular_IOR_Level=0.3)
    t = m.node("ShaderNodeBsdfTranslucent", None, Color=m.mix(1.0, col, "#f0f0a0", "MULTIPLY"))
    mx = m.node("ShaderNodeMixShader", None, Fac=glow)
    m.nt.links.new(p.outputs[0], mx.inputs[1])
    m.nt.links.new(t.outputs[0], mx.inputs[2])
    m.nt.links.new(mx.outputs[0], m.out.inputs[0])
    return m.mask("sway", sway).mat


def water(name, deep, shallow, ripple=0.12, rough=0.04, scale=3.0):
    """Running water. The mesh carries its direction as `fx, fy, fz` and its foam as `foam`; the renderer lets it flow."""
    m = Mat(name)
    n = m.noise(scale, 4, 0.5, dist=0.6)
    foam = m.attr("foam")
    col = m.mix(m.ramp(m.noise(1.2, 3), [(0.35, 0.0), (0.7, 1.0)]), deep, shallow)
    col = m.mix(m.math("MULTIPLY", foam, m.ramp(m.noise(9, 5, 0.7), [(0.35, 0.35), (0.6, 1.0)])), col, "#f2f6f6")
    m.principled(col, m.math("ADD", m.math("MULTIPLY", foam, 0.5), rough), normal=m.bump(n, ripple, 0.05), Specular_IOR_Level=0.8)
    way = m.node("ShaderNodeCombineXYZ", None, X=m.attr("fx"), Y=m.attr("fy"), Z=m.attr("fz"))
    m.mask("flow", way.outputs[0], "Color")
    return m.mask("foam", foam).mask("water").mat


# ── plants and rocks ─────────────────────────────────────────────────────────
def tufts(name, mat, blades=9, height=0.12, width=0.009, spread=0.05, variants=5, lean=0.55):
    """Grass tufts to scatter."""
    col = source(name)
    for v in range(variants):
        V, F = [], []
        for _ in range(blades):
            a, h = rng.uniform(0, 2 * math.pi), height * rng.uniform(0.55, 1.15)
            o = np.array([*rng.normal(0, spread / 2, 2), 0])
            d, side = np.array([math.cos(a), math.sin(a), 0]), np.array([-math.sin(a), math.cos(a), 0])
            k, b = rng.uniform(0.15, lean), len(V)
            for t in (0, 0.4, 0.75):
                c = o + d * h * k * t * t + np.array([0, 0, h * t * (1 - 0.25 * k * t)])
                w = width * (1 - 0.55 * t)
                V += [c - side * w, c + side * w]
            V.append(o + d * h * k * 1.1 + np.array([0, 0, h * (1 - 0.35 * k)]))
            F += [[b, b + 1, b + 3, b + 2], [b + 2, b + 3, b + 5, b + 4], [b + 4, b + 5, b + 6]]
        mesh(f"{name}{v}", V, F, mat, col, True)
    return col


def rocks(name, mat, variants=6, detail=4, sharp=0.5):
    """Displaced boulders of radius about 1 to scatter."""
    col = source(name)
    for v in range(variants):
        bm = bmesh.new()
        bmesh.ops.create_icosphere(bm, subdivisions=detail, radius=1)
        P = np.array([x.co[:] for x in bm.verts])
        # Slice with random planes for facets, then roughen.
        for _ in range(11):
            n = rng.normal(size=3)
            n /= np.linalg.norm(n)
            d = rng.uniform(0.55, 0.9)
            over = np.maximum(P @ n - d, 0)
            P -= np.outer(over * (0.6 + 0.4 * sharp), n)
        q = fbm(P[:, 0] + 5 * v, P[:, 1] + P[:, 2] * 1.7, 2.6, 4, v)
        P *= (0.86 + 0.28 * q)[:, None]
        P *= [1, rng.uniform(0.7, 1), rng.uniform(0.55, 0.85)]
        for x, p in zip(bm.verts, P):
            x.co = p
        me = bpy.data.meshes.new(f"{name}{v}")
        bm.to_mesh(me)
        bm.free()
        me.polygons.foreach_set("use_smooth", np.ones(len(me.polygons), dtype=bool))
        me.materials.append(mat)
        link(bpy.data.objects.new(f"{name}{v}", me), col)
    return col


def foliage(points, normals, size, mat, name, col=None, squash=0.55):
    """Leaves as bent quads around the given points."""
    n = len(points)
    a = normals + rng.normal(0, 0.55, (n, 3))
    a /= np.linalg.norm(a, axis=1, keepdims=True)
    t = np.cross(a, rng.normal(size=(n, 3)))
    t /= np.linalg.norm(t, axis=1, keepdims=True) + 1e-9
    b = np.cross(a, t)
    s = (size * rng.uniform(0.6, 1.25, n))[:, None]
    P = np.asarray(points)
    V = np.stack([P - t * s, P - b * s * squash + a * s * 0.18, P + t * s, P + b * s * squash + a * s * 0.18], 1).reshape(-1, 3)
    return mesh(name, V, np.arange(4 * n).reshape(-1, 4), mat, col)


def join(a, b):
    """Merge mesh b into a, keeping both materials."""
    bpy.context.view_layer.update()
    bm = bmesh.new()
    bm.from_mesh(a.data)
    start = len(a.data.materials)
    n = len(bm.faces)
    for m in b.data.materials:
        a.data.materials.append(m)
    bm.from_mesh(b.data)
    bm.faces.ensure_lookup_table()
    for f in bm.faces[n:]:
        f.material_index += start
    bm.to_mesh(a.data)
    bm.free()
    bpy.data.objects.remove(b)
    return a


# ── props ────────────────────────────────────────────────────────────────────
FIRES = []  # places where the renderer adds live flames: x, y, z, size


def light(x, y, z, color, power, radius=0.1):
    d = bpy.data.lights.new("point", "POINT")
    d.color, d.energy, d.shadow_soft_size = color, power, radius
    ob = link(bpy.data.objects.new("point", d))
    ob.location = (x, y, z)
    return ob

