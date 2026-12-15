import bpy, sys, math, numpy as np
from mathutils import Vector
src, out = sys.argv[sys.argv.index("--") + 1:][:2]
EL = math.radians(50); RES = 320; VIEWS = 4
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
name = sys.argv[sys.argv.index("--") + 3]
meshes = [o for o in bpy.context.scene.objects if o.type == "MESH" and o.name == name]
for o in bpy.context.scene.objects:
    if o.type == "MESH" and o.name != name: o.hide_render = True
def bounds():
    lo = Vector((1e9,) * 3); hi = Vector((-1e9,) * 3)
    for o in meshes:
        for c in o.bound_box:
            w = o.matrix_world @ Vector(c)
            lo = Vector(map(min, lo, w)); hi = Vector(map(max, hi, w))
    return lo, hi
lo, hi = bounds()
for o in meshes:
    o.location.x -= (lo.x + hi.x) / 2; o.location.y -= (lo.y + hi.y) / 2
bpy.context.view_layer.update()
lo, hi = bounds()
pivot = bpy.data.objects.new("pivot", None); bpy.context.scene.collection.objects.link(pivot)
for o in meshes: o.parent = pivot
h = hi.z - lo.z
rad = math.hypot(hi.x, hi.y) * 0.9
S = (h * math.cos(EL) + 2 * rad * math.sin(EL)) * 1.06
S = max(S, 2 * rad * 1.06)
centre = Vector((0, 0, lo.z + h / 2))
cam_data = bpy.data.cameras.new("cam"); cam_data.type = "ORTHO"; cam_data.ortho_scale = S
cam = bpy.data.objects.new("cam", cam_data); bpy.context.scene.collection.objects.link(cam)
cam.location = centre + Vector((0, -math.cos(EL), math.sin(EL))) * (h + rad) * 4
cam.rotation_euler = (math.pi / 2 - EL, 0, 0)
cam_data.clip_end = (h + rad) * 20
sc = bpy.context.scene; sc.camera = cam
sun_data = bpy.data.lights.new("sun", "SUN"); sun_data.energy = 4.0; sun_data.color = (1.0, 0.93, 0.8); sun_data.angle = 0.05
sun = bpy.data.objects.new("sun", sun_data); sc.collection.objects.link(sun)
d = Vector((-20, -8, 15)).normalized()
sun.rotation_euler = d.to_track_quat("Z", "Y").to_euler()
world = bpy.data.worlds.new("w"); sc.world = world; world.use_nodes = True
bg = world.node_tree.nodes["Background"]; bg.inputs[0].default_value = (0.5, 0.62, 0.85, 1); bg.inputs[1].default_value = 1.1
sc.render.engine = "CYCLES"; sc.cycles.samples = 40; sc.cycles.use_denoising = False
sc.render.film_transparent = True; sc.render.resolution_x = RES; sc.render.resolution_y = RES; sc.render.resolution_percentage = 100
sc.view_settings.view_transform = "Standard"
sc.render.image_settings.file_format = "PNG"; sc.render.image_settings.color_mode = "RGBA"
atlas = np.zeros((RES, RES * VIEWS, 4), dtype=np.float32)
for i in range(VIEWS):
    pivot.rotation_euler = (0, 0, i * math.pi * 2 / VIEWS + 0.4)
    sc.render.filepath = f"{out}_v{i}.png"
    bpy.ops.render.render(write_still=True)
    img = bpy.data.images.load(sc.render.filepath)
    atlas[:, i * RES:(i + 1) * RES, :] = np.array(img.pixels[:], dtype=np.float32).reshape(RES, RES, 4)
res = bpy.data.images.new("atlas", RES * VIEWS, RES, alpha=True)
res.pixels = atlas.ravel(); res.filepath_raw = out + ".png"; res.file_format = "PNG"; res.save()
anchor = 0.5 - (h / 2 * math.cos(EL)) / S
print(f"BAKED {out} height={h:.3f} radius={rad:.3f} span={S:.3f} anchorV={anchor:.4f} spanPerHeight={S/h:.4f}")
