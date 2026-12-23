"""Light, camera and render settings shared by everything on the adventure table."""
import math

import bpy

import kit

# The camera of the map, mirrored in apps/web/src/features/adventure/lib/mapLayout.ts: it looks down along (0, -24, -18).
BACK, UP = 18.0, 24.0


def start(samples):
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
    c.device, c.samples, c.use_adaptive_sampling, c.adaptive_threshold = "GPU", samples, True, 0.015
    c.use_denoising, c.denoiser = True, "OPENIMAGEDENOISE"
    c.max_bounces, c.diffuse_bounces, c.glossy_bounces = 6, 3, 3
    c.sample_clamp_indirect = 6
    c.caustics_reflective = c.caustics_refractive = False
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.look = "AgX - Medium High Contrast"
    scene.view_settings.exposure = 1.0
    scene.render.image_settings.file_format = "PNG"
    kit.rng = kit.np.random.default_rng(11)
    return scene


def light(scene):
    """Evening light through the smoke hole, from the upper left as on the battlefields, and a dim warm room."""
    az, el = math.radians(-52), math.radians(44)
    sun = bpy.data.lights.new("sun", "SUN")
    sun.energy, sun.color, sun.angle = 3.6, (1.0, 0.88, 0.72), math.radians(14)
    ob = kit.link(bpy.data.objects.new("sun", sun))
    ob.rotation_euler = kit.Vector((math.cos(el) * math.sin(az), math.cos(el) * math.cos(az), math.sin(el))).to_track_quat("Z", "Y").to_euler()
    scene.world.use_nodes = True
    bg = scene.world.node_tree.nodes["Background"]
    bg.inputs[0].default_value, bg.inputs[1].default_value = kit.srgb("#6f6c68"), 0.9


def camera(scene, y, width, height=None):
    """An upright look at the row of pieces, from where the player looks at the map."""
    cam = bpy.data.cameras.new("cam")
    cam.type, cam.ortho_scale = "ORTHO", width
    ob = kit.link(bpy.data.objects.new("cam", cam))
    ob.location = (0, y - BACK, UP + 0.6)
    ob.rotation_euler = (math.atan2(BACK, UP), 0, 0)
    scene.camera = ob
    return ob


def floor():
    m = kit.Mat("vellum")
    m.principled(m.ramp(m.noise(1.5, 6), [(0.3, "#7d6c4c"), (0.7, "#a08d67")]), 0.9)
    return kit.mesh("floor", [(-40, -40, 0), (40, -40, 0), (40, 40, 0), (-40, 40, 0)], [[0, 1, 2, 3]], m.mat)
