"""Bake the table and its pieces: blender -b --factory-startup -P bake.py -- out/dir [--samples 128] [--width 3072] [--look]

Writes ground.png (everything flat, from above), sheet.png (where the map lies), shadows.png (what each piece casts on the
map), models.bin and models.json (the pieces and the gear, their light painted on their points).
"""
import argparse
import json
import math
import os
import sys
import time

import bmesh
import bpy
import numpy as np

here = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [here, os.path.join(here, "../battlefield")]
import kit  # noqa: E402
import pieces  # noqa: E402
import studio  # noqa: E402
import table  # noqa: E402

args = argparse.ArgumentParser()
args.add_argument("out")
args.add_argument("--samples", type=int, default=128)
args.add_argument("--width", type=int, default=3072)
args.add_argument("--look", action="store_true", help="only a picture of the table with everything on it")
args = args.parse_args(sys.argv[sys.argv.index("--") + 1 :])
os.makedirs(args.out, exist_ok=True)
t0 = time.time()
scene = studio.start(args.samples)
studio.light(scene)
stuff = pieces.Stuff()
APART, AWAY = 6.0, 300.0  # the pieces stand in a row of their own, far from the table
models = {}
for k, (name, make) in enumerate(pieces.PIECES.items()):
    models[name] = {"parts": pieces.turn(make(stuff), (k * APART, AWAY, 0)), "origin": (k * APART, AWAY, 0), "points": 0.036}
for name, parts in table.build(stuff):
    models[name] = {"parts": parts, "origin": (0, 0, 0), "points": 0.11}
hide = kit.Mat("row")
hide.principled("#a79c85", 0.9)
kit.mesh("row", [(-20, AWAY - 12, 0), (60, AWAY - 12, 0), (60, AWAY + 12, 0), (-20, AWAY + 12, 0)], [[0, 1, 2, 3]], hide.mat)
print("BUILT", round(time.time() - t0, 1), flush=True)


def picture(name, x0, x1, y0, y1, width):
    cam = bpy.data.cameras.new(name)
    cam.type, cam.ortho_scale, cam.sensor_fit = "ORTHO", x1 - x0, "HORIZONTAL"
    ob = kit.link(bpy.data.objects.new(name, cam))
    ob.location = ((x0 + x1) / 2, (y0 + y1) / 2, 60)
    scene.camera = ob
    scene.render.resolution_x, scene.render.resolution_y = width, round(width * (y1 - y0) / (x1 - x0))
    scene.render.image_settings.color_mode = "RGB"
    scene.render.filepath = os.path.join(args.out, name + ".png")
    bpy.ops.render.render(write_still=True)
    print(name, round(time.time() - t0, 1), flush=True)


if args.look:
    ob = studio.camera(scene, 0, 27.3)
    ob.data.type, ob.data.lens, ob.data.sensor_width = "PERSP", 36 * 30 / 27.3, 36
    scene.render.resolution_x, scene.render.resolution_y = 1600, 900
    for y in (-8, 1, 10):
        ob.location = (0, y - studio.BACK, studio.UP)
        scene.render.filepath = os.path.join(args.out, f"look{y}.png")
        bpy.ops.render.render(write_still=True)
    print("DONE", round(time.time() - t0, 1), flush=True)
    sys.exit()

for m in models.values():
    for ob in m["parts"]:
        ob.visible_camera = False
picture("ground", table.LEFT, table.RIGHT, table.NEAR, table.FAR, args.width)
picture("shadows", -APART / 2, (len(pieces.PIECES) - 0.5) * APART, AWAY - APART / 2, AWAY + APART / 2, 192 * len(pieces.PIECES))

# where the sheet lies
w, h = args.width // 2, round(args.width / 2 * (table.FAR - table.NEAR) / (table.RIGHT - table.LEFT))
X, Y = np.meshgrid(np.linspace(table.LEFT, table.RIGHT, w), np.linspace(table.NEAR, table.FAR, h))
mask = kit.smooth(0.03, -0.03, table.sheet_edge(X, Y)).astype(np.float32)
img = bpy.data.images.new("sheet", w, h)
img.colorspace_settings.name = "Non-Color"
img.pixels.foreach_set(np.stack([mask, mask, mask, 0 * mask + 1], -1).ravel())
img.filepath_raw, img.file_format = os.path.join(args.out, "sheet.png"), "PNG"
img.save()


# ── the models ───────────────────────────────────────────────────────────────
def face_out(bm, world):
    """Light is gathered on the side a face looks to, and not every shape is made looking outwards."""
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
    bm.normal_update()
    up = world.to_3x3().inverted() @ kit.Vector((0, -studio.BACK, studio.UP))
    left = set(bm.faces)
    while left:
        part = [left.pop()]
        for f in part:
            for e in f.edges:
                for g in e.link_faces:
                    if g in left:
                        left.discard(g)
                        part.append(g)
        A, N, C = (np.array(q) for q in ([f.calc_area() for f in part], [f.normal for f in part], [f.calc_center_median() for f in part]))
        if np.linalg.norm((N * A[:, None]).sum(0)) > 0.4 * A.sum():  # a cloth or a dish looks at the player
            out = N @ np.array(up) @ A
        else:  # anything with a body looks away from its middle
            out = ((C - (C * A[:, None]).sum(0) / max(A.sum(), 1e-12)) * N).sum(1) @ A
        if out < 0:
            bmesh.ops.reverse_faces(bm, faces=part)


def solid(ob, points):
    """Apply what shapes the mesh, and give it points close enough together to paint on."""
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(dg))
    ob.modifiers.clear()
    ob.data = me
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.triangulate(bm, faces=bm.faces)
    face_out(bm, ob.matrix_world)
    size = sum(ob.matrix_world.to_scale()) / 3
    for _ in range(9):
        long = [e for e in bm.edges if e.calc_length() * size > points * 1.7]
        if not long:
            break
        bmesh.ops.subdivide_edges(bm, edges=long, cuts=1)
        bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 3])
    bm.to_mesh(me)
    bm.free()
    a = me.color_attributes.new("light", "FLOAT_COLOR", "POINT")
    me.color_attributes.active_color = a
    me.color_attributes.render_color_index = list(me.color_attributes).index(a)


for m in models.values():
    for ob in m["parts"]:
        solid(ob, m["points"])
bpy.context.view_layer.update()
print("SOLID", round(time.time() - t0, 1), flush=True)

bake = scene.render.bake
bake.target, bake.view_from = "VERTEX_COLORS", "ACTIVE_CAMERA"
scene.cycles.samples, scene.cycles.use_adaptive_sampling = args.samples * 2, False
eye = studio.camera(scene, 0, 10)
eye.data.type = "PERSP"
count, data, index, meta = 0, [], [], {}
for name, m in models.items():
    obs = m["parts"]
    middle = np.mean([list(ob.matrix_world @ kit.Vector(ob.bound_box[0])) for ob in obs], 0)
    eye.location = (middle[0] * (m["origin"][1] != 0), middle[1] - studio.BACK, studio.UP)
    bpy.ops.object.select_all(action="DESELECT")
    for ob in obs:
        ob.select_set(True)
    bpy.context.view_layer.objects.active = obs[0]
    bpy.ops.object.bake(type="COMBINED")
    P, N, C, F, base = [], [], [], [], 0
    for ob in obs:  # one that comes out black most likely looks inwards
        me, n = ob.data, len(ob.data.vertices)
        co, no, col = np.empty(n * 3, np.float32), np.empty(n * 3, np.float32), np.empty(n * 4, np.float32)
        me.vertices.foreach_get("co", co)
        me.vertex_normals.foreach_get("vector", no)
        me.color_attributes["light"].data.foreach_get("color", col)
        W = np.array(ob.matrix_world)
        P.append(co.reshape(-1, 3) @ W[:3, :3].T + W[:3, 3] - np.array(m["origin"]))
        no = no.reshape(-1, 3) @ np.linalg.inv(W[:3, :3])
        N.append(no / np.maximum(np.linalg.norm(no, axis=1, keepdims=True), 1e-6))
        C.append(col.reshape(-1, 4)[:, :3])
        if C[-1].mean() < 0.002:
            print("BLACK", name, ob.name, C[-1].mean(), flush=True)
        f = np.empty(len(me.polygons) * 3, np.int32)
        me.polygons.foreach_get("vertices", f)
        F.append(f.reshape(-1, 3) + base)
        base += n
    P, N, C, F = (np.concatenate(q) for q in (P, N, C, F))
    data.append((P, N, C))
    index.append(F)
    meta[name] = {"points": len(P), "corners": int(F.size)}
    print(name, len(P), round(time.time() - t0, 1), flush=True)

# The same look as the pictures: let Blender develop the baked light like a photograph.
C = np.concatenate([c for _, _, c in data])
side = math.ceil(math.sqrt(len(C)))
sheet = np.ones((side * side, 4), np.float32)
sheet[: len(C), :3] = C
raw = bpy.data.images.new("raw", side, side, float_buffer=True)
raw.colorspace_settings.name = "Linear Rec.709"
raw.pixels.foreach_set(sheet.ravel())
scene.render.image_settings.color_depth = "16"
developed = os.path.join(args.out, "points.png")
raw.save_render(developed, scene=scene)
back = bpy.data.images.load(developed)
back.colorspace_settings.name = "Non-Color"
flat = np.empty(side * side * 4, np.float32)
back.pixels.foreach_get(flat)
C = flat.reshape(-1, 4)[: len(C), :3]
os.remove(developed)

# x, z, -y as the renderer has them; positions in 16 bits over each model's own box, then normals and colours in 8.
blob, at, start = bytearray(), 0, 0
for (name, m), (P, N, _), F in zip(meta.items(), data, index):
    P, N = P[:, [0, 2, 1]] * [1, 1, -1], N[:, [0, 2, 1]] * [1, 1, -1]
    lo, size = P.min(0), np.maximum(P.max(0) - P.min(0), 1e-6)
    n = len(P)
    m["low"], m["size"] = [round(float(v), 4) for v in lo], [round(float(v), 4) for v in size]
    pos = np.zeros((n, 4), np.uint16)
    pos[:, :3] = np.round((P - lo) / size * 65535)
    nor = np.zeros((n, 4), np.int8)
    nor[:, :3] = np.round(N * 127)
    col = np.full((n, 4), 255, np.uint8)
    col[:, :3] = np.round(np.clip(C[start : start + n], 0, 1) * 255)
    start += n
    wide = n > 65535
    m["at"] = len(blob)
    blob += pos.tobytes() + nor.tobytes() + col.tobytes()
    m["index"] = len(blob)
    m["wide"] = wide
    blob += F.astype(np.uint32 if wide else np.uint16).tobytes()
    blob += b"\0" * (-len(blob) % 4)
with open(os.path.join(args.out, "models.bin"), "wb") as f:
    f.write(blob)
flames = [[round(x, 3), round(z, 3), round(-y, 3), round(size, 3)] for x, y, z, size in table.FLAMES]
with open(os.path.join(args.out, "models.json"), "w") as f:
    json.dump({"ground": [table.LEFT, -table.FAR, table.RIGHT, -table.NEAR], "pieces": list(pieces.PIECES), "flames": flames, "models": meta}, f)
print("DONE", round(time.time() - t0, 1), len(blob) // 1024, "kB", flush=True)
