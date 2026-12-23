"""A quick look at the pieces: blender -b --factory-startup -P look.py -- out.png [names...]"""
import math
import os
import sys

import bpy

here = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [here, os.path.join(here, "../battlefield")]
import kit  # noqa: E402
import pieces  # noqa: E402
import studio  # noqa: E402

out, *names = sys.argv[sys.argv.index("--") + 1 :]
names = names or list(pieces.PIECES)
SIZE = 300 if len(names) > 3 else 700
scene = studio.start(64)
stuff = pieces.Stuff()
for k, name in enumerate(names):
    pieces.turn(pieces.PIECES[name](stuff), ((k - (len(names) - 1) / 2) * 1.9, 0, 0))
studio.floor()
studio.light(scene)
studio.camera(scene, 0.0, len(names) * 1.9 + 0.6, 2.9)
scene.render.resolution_x, scene.render.resolution_y = SIZE * len(names), round(SIZE * len(names) * 2.9 / (len(names) * 1.9 + 0.6))
scene.render.filepath = out
bpy.ops.render.render(write_still=True)
print("DONE")
