"""Render one battlefield. Run through build.mjs, or directly for a quick look:

blender -b --factory-startup -P render.py -- road out/dir --density 0.8 --samples 32 --crop --beauty
"""
import argparse
import importlib
import json
import math
import os
import sys
import time

import bpy
import numpy as np

sys.path.insert(0, os.path.dirname(__file__))
import kit  # noqa: E402

args = argparse.ArgumentParser()
args.add_argument("scene", help="a file in scenes/")
args.add_argument("out")
args.add_argument("--density", type=float, default=1.6, help="render pixels per stage pixel")
args.add_argument("--samples", type=int, default=160)
args.add_argument("--crop", action="store_true", help="only the 16:9 view, for previews")
args.add_argument("--window", help="left,right,up,down in stage pixels from the optical centre, to look at a detail")
args.add_argument("--beauty", action="store_true", help="only the picture, without what the shaders need")
args = args.parse_args(sys.argv[sys.argv.index("--") + 1 :])

# The view, mirrored in packages/renderer/src/arena/camera.ts. FOCAL is in stage pixels (stage height 900) at full size;
# EXTENT is how far the picture reaches from the optical centre, enough for every aspect from 4:3 to 21:9.
ELEVATION, DISTANCE, FOCAL = math.radians(58), 12.5, 1090
EXTENT = (1064, 1064, 330, 600)
extent = tuple(map(float, args.window.split(","))) if args.window else (800, 800, 312, 588) if args.crop else EXTENT

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.world = bpy.data.worlds.new("world")
scene.render.engine = "CYCLES"
prefs = bpy.context.preferences.addons["cycles"].preferences
prefs.compute_device_type = "METAL"
prefs.get_devices()
for d in prefs.devices:
    d.use = d.type == "METAL"
c = scene.cycles
c.device, c.samples, c.use_adaptive_sampling, c.adaptive_threshold = "GPU", args.samples, True, 0.015
c.use_denoising, c.denoiser = True, "OPENIMAGEDENOISE"
c.max_bounces, c.diffuse_bounces, c.glossy_bounces, c.transmission_bounces = 6, 3, 3, 4
c.sample_clamp_indirect = 6
c.caustics_reflective = c.caustics_refractive = False
scene.view_settings.view_transform = "AgX"

t0 = time.time()
kit.rng = np.random.default_rng(11)
spec = importlib.import_module(f"scenes.{args.scene}").build()

# sun and sky
az, el = math.radians(spec["sun"]["azimuth"]), math.radians(spec["sun"]["elevation"])
to_sun = (math.cos(el) * math.sin(az), math.cos(el) * math.cos(az), math.sin(el))
sun = bpy.data.lights.new("sun", "SUN")
sun.energy, sun.color, sun.angle = spec["sun"]["power"], spec["sun"]["color"], math.radians(spec["sun"]["softness"])
so = kit.link(bpy.data.objects.new("sun", sun))
so.rotation_euler = kit.Vector(to_sun).to_track_quat("Z", "Y").to_euler()
w = scene.world
w.use_nodes = True
nt = w.node_tree
nt.nodes.clear()
tc, sep, ramp, bg, out = (nt.nodes.new(k) for k in ("ShaderNodeTexCoord", "ShaderNodeSeparateXYZ", "ShaderNodeValToRGB", "ShaderNodeBackground", "ShaderNodeOutputWorld"))
nt.links.new(tc.outputs["Generated"], sep.inputs[0])
nt.links.new(sep.outputs[2], ramp.inputs[0])
els = ramp.color_ramp.elements
low, high = spec["sky"]["horizon"], spec["sky"]["zenith"]
els[0].position, els[0].color, els[1].position, els[1].color = 0.0, kit.srgb(low), 0.75, kit.srgb(high)
nt.links.new(ramp.outputs[0], bg.inputs[0])
bg.inputs[1].default_value = spec["sky"]["power"]
nt.links.new(bg.outputs[0], out.inputs[0])
scene.view_settings.exposure = spec["exposure"]
scene.view_settings.look = "AgX - Medium High Contrast"

# camera
left, right, up, down = extent
W, H = left + right, up + down
cam = bpy.data.cameras.new("cam")
cam.sensor_fit, cam.sensor_width, cam.lens = "HORIZONTAL", 36, FOCAL / W * 36
cam.shift_x, cam.shift_y = (right - left) / 2 / W, (up - down) / 2 / W
co = kit.link(bpy.data.objects.new("cam", cam))
co.location = (0, -DISTANCE * math.cos(ELEVATION), DISTANCE * math.sin(ELEVATION))
co.rotation_euler = (math.pi / 2 - ELEVATION, 0, 0)
scene.camera = co
r = scene.render
r.resolution_x, r.resolution_y, r.resolution_percentage = round(W * args.density), round(H * args.density), 100
r.image_settings.file_format, r.image_settings.color_mode, r.image_settings.color_depth = "PNG", "RGB", "8"
os.makedirs(args.out, exist_ok=True)
r.filepath = os.path.join(args.out, "ground.png")

vl = bpy.context.view_layer
MASKS = {"glow": "VALUE", "sway": "VALUE"}
if not args.beauty:
    vl.use_pass_position = vl.use_pass_normal = True
    for name, kind in MASKS.items():
        a = vl.aovs.add()
        a.name, a.type = name, kind
    scene.use_nodes = True
    ct = scene.node_tree
    rl = next((n for n in ct.nodes if n.type == "R_LAYERS"), None) or ct.nodes.new("CompositorNodeRLayers")
    fo = ct.nodes.new("CompositorNodeOutputFile")
    fo.base_path = args.out
    fo.format.file_format, fo.format.color_mode, fo.format.color_depth = "OPEN_EXR", "RGBA", "32"
    fo.file_slots.clear()
    for name, socket in [("position", "Position"), ("normal", "Normal"), *((n, n) for n in MASKS)]:
        fo.file_slots.new(f"{name}-")
        ct.links.new(rl.outputs[socket], fo.inputs[-1])

print("BUILT", round(time.time() - t0, 1), "s, objects", len(scene.objects), flush=True)
bpy.ops.render.render(write_still=True)


def pixels(img):
    a = np.empty(img.size[0] * img.size[1] * 4, np.float32)
    img.pixels.foreach_get(a)
    return a.reshape(img.size[1], img.size[0], 4)


def load(name):
    path = os.path.join(args.out, f"{name}-{scene.frame_current:04d}.exr")
    img = bpy.data.images.load(path)
    img.colorspace_settings.name = "Non-Color"
    a = pixels(img)
    os.remove(path)
    return a


def save(name, rgba):
    if rgba.shape[2] == 3:
        rgba = np.concatenate([rgba, np.ones((*rgba.shape[:2], 1))], -1)
    img = bpy.data.images.new(name, rgba.shape[1], rgba.shape[0], alpha=True)
    img.colorspace_settings.name, img.alpha_mode = "Non-Color", "CHANNEL_PACKED"
    img.pixels.foreach_set(np.clip(rgba, 0, 1).astype(np.float32).ravel())
    img.filepath_raw, img.file_format = os.path.join(args.out, name + ".png"), "PNG"
    img.save()


if not args.beauty:
    position, n = load("position"), load("normal")
    # relief: surface direction in the renderer's axes (x, z = -y), and height
    save("relief", np.stack([n[..., 0] * 0.5 + 0.5, -n[..., 1] * 0.5 + 0.5, (position[..., 2] + 2) / 5], -1))
    # masks: things that glow, and how far the wind moves what grows
    glow, sway = load("glow")[..., 0], load("sway")[..., 0]
    save("masks", np.stack([glow, sway, 0 * glow], -1))
    live = {
        "sun": [round(float(v), 4) for v in (to_sun[0], to_sun[2], -to_sun[1])],
        "fires": [[x, z, round(-y, 3), size] for x, y, z, size in kit.FIRES],
        "dust": spec["air"]["dust"],  # the colour a blow raises
        "mist": spec["air"]["mist"],
        "snow": spec["air"].get("snow", False),
    }
    with open(os.path.join(args.out, "scene.json"), "w") as f:
        json.dump(live, f)
print("DONE", round(time.time() - t0, 1), "s", flush=True)
