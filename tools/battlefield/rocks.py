"""Four loose boulders side by side on nothing, for the spells that bring the mountain down. Run by build.mjs."""

import math
import os
import sys

import bpy
import numpy as np

sys.path.insert(0, os.path.dirname(__file__))
import kit  # noqa: E402

out = sys.argv[sys.argv.index("--") + 1]
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.world = bpy.data.worlds.new("world")
scene.world.use_nodes = True
sky = scene.world.node_tree.nodes["Background"]
sky.inputs[0].default_value, sky.inputs[1].default_value = (0.42, 0.5, 0.62, 1), 0.35
scene.render.engine = "CYCLES"
scene.cycles.samples, scene.cycles.use_denoising = 96, True
scene.view_settings.view_transform = "AgX"
scene.view_settings.look = "AgX - Medium High Contrast"
kit.rng = np.random.default_rng(23)

mat = kit.stone("boulder", "#1d1916", "#5d5348", "#a39682", rough=0.85, scale=1.3, bump=0.8, crack=0.5)
source = kit.rocks("boulder", mat, variants=4, detail=6, sharp=0.9)
for i, rock in enumerate(sorted(source.objects, key=lambda o: o.name)):
    o = kit.link(bpy.data.objects.new(f"b{i}", rock.data))
    o.location, o.rotation_euler = (i * 2.2 - 3.3, 0, 0), (0.7 * i, 0.4 * i, 1.3 * i)

sun = bpy.data.lights.new("sun", "SUN")
sun.energy, sun.color, sun.angle = 5.0, (1.0, 0.9, 0.76), math.radians(4)
so = kit.link(bpy.data.objects.new("sun", sun))
so.rotation_euler = (math.radians(-38), math.radians(-42), 0)
cam = bpy.data.cameras.new("cam")
cam.type, cam.ortho_scale = "ORTHO", 8.8
co = kit.link(bpy.data.objects.new("cam", cam))
co.location = (0, 0, 8)
scene.camera = co
r = scene.render
r.resolution_x, r.resolution_y, r.film_transparent = 1024, 256, True
r.image_settings.file_format, r.image_settings.color_mode = "PNG", "RGBA"
r.filepath = out
bpy.ops.render.render(write_still=True)
print("DONE", out)
