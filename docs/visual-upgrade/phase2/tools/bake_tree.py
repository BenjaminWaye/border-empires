# Bakes a Poly Haven tree model into a sprite strip for the Diorama slice.
#   blender -b --python bake_tree.py -- <model.gltf> <out-prefix> <object-name> <round|cone> <copies>
# The scanned trees are sparse, so the crown is thickened by layering rotated
# copies of the same tree round one trunk, with a dark core so no ground shows
# through. Rendered from the game's viewing angle (50 degrees) with the sun on
# the left. Prints the numbers diorama-tree-sprites.ts needs.
import bpy, sys, math, random, numpy as np
from mathutils import Vector
src, out, name, shape, copies = sys.argv[sys.argv.index("--") + 1:][:5]
copies = int(copies)
EL = math.radians(50); RES = 448; VIEWS = 4
random.seed(7)
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
sc = bpy.context.scene
base = next(o for o in sc.objects if o.type == "MESH" and o.name == name)
for o in sc.objects:
    if o.type == "MESH" and o is not base: o.hide_render = True
def bounds(objs):
    lo = Vector((1e9,) * 3); hi = Vector((-1e9,) * 3)
    for o in objs:
        for c in o.bound_box:
            w = o.matrix_world @ Vector(c)
            lo = Vector(map(min, lo, w)); hi = Vector(map(max, hi, w))
    return lo, hi
lo, hi = bounds([base])
base.location.x -= (lo.x + hi.x) / 2; base.location.y -= (lo.y + hi.y) / 2
bpy.context.view_layer.update()
lo, hi = bounds([base])
h0 = hi.z - lo.z; r0 = max(hi.x, hi.y)
pivot = bpy.data.objects.new("pivot", None); sc.collection.objects.link(pivot)
trees = [base]
for i in range(1, copies):
    c = base.copy(); sc.collection.objects.link(c); trees.append(c)
    c.rotation_mode = "XYZ"
    spread = 0.42 if shape == "round" else 0.03
    c.rotation_euler = (random.uniform(-spread, spread), random.uniform(-spread, spread), i * 2.399 + random.uniform(-0.3, 0.3))
    s = random.uniform(0.82, 1.05)
    c.scale = (c.scale.x * s, c.scale.y * s, c.scale.z * s)
    c.location.x += random.uniform(-1, 1) * r0 * (0.22 if shape == "round" else 0.0)
    c.location.y += random.uniform(-1, 1) * r0 * (0.22 if shape == "round" else 0.0)
for o in trees: o.parent = pivot
dark = bpy.data.materials.new("core"); dark.use_nodes = True
dark.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.012, 0.035, 0.01, 1)
dark.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = 1
if shape == "round":
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=3, radius=1, location=(0, 0, h0 * 0.5))
    core = bpy.context.active_object; core.scale = (r0 * 0.36, r0 * 0.36, h0 * 0.16)
else:
    bpy.ops.mesh.primitive_cone_add(vertices=16, radius1=r0 * 0.45, depth=h0 * 0.8, location=(0, 0, h0 * 0.5))
    core = bpy.context.active_object
core.data.materials.append(dark); core.parent = pivot
bpy.context.view_layer.update()
lo, hi = bounds(trees)
h = hi.z - max(lo.z, 0)
rad = max(abs(lo.x), abs(hi.x), abs(lo.y), abs(hi.y)) * 0.92
S = max(h * math.cos(EL) + 2 * rad * math.sin(EL), 2 * rad) * 1.04
centre = Vector((0, 0, h / 2))
cam_data = bpy.data.cameras.new("cam"); cam_data.type = "ORTHO"; cam_data.ortho_scale = S
cam = bpy.data.objects.new("cam", cam_data); sc.collection.objects.link(cam)
cam.location = centre + Vector((0, -math.cos(EL), math.sin(EL))) * (h + rad) * 4
cam.rotation_euler = (math.pi / 2 - EL, 0, 0)
cam_data.clip_end = (h + rad) * 20
sc.camera = cam
sun_data = bpy.data.lights.new("sun", "SUN"); sun_data.energy = 5.5; sun_data.color = (1.0, 0.93, 0.78); sun_data.angle = 0.05
sun = bpy.data.objects.new("sun", sun_data); sc.collection.objects.link(sun)
sun.rotation_euler = Vector((-20, -8, 15)).normalized().to_track_quat("Z", "Y").to_euler()
world = bpy.data.worlds.new("w"); sc.world = world; world.use_nodes = True
bg = world.node_tree.nodes["Background"]; bg.inputs[0].default_value = (0.45, 0.6, 0.9, 1); bg.inputs[1].default_value = 0.8
sc.render.engine = "CYCLES"; sc.cycles.samples = 48; sc.cycles.use_denoising = False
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
print(f"BAKED {out} spanPerHeight={S / h:.4f} anchor={0.5 - (h / 2 * math.cos(EL)) / S:.4f}")
