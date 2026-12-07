# Builds the two Planetary Defense camp models drawn by
# packages/client/src/client-map-3d-planetary-defense-camp/:
#
#   planetary-defense-camp.glb    a camp on open land: a concrete pillbox with
#                                 a sandbag-and-timber barricade along its
#                                 front edge and a machine-gun checkpoint at
#                                 the front-right corner.
#   planetary-defense-banner.glb  a camp in a captured town or dock: only the
#                                 force's war banner, its emblem repainted as
#                                 the Insurgents' raised fist
#                                 (planetary_defense_banner_fist.py), so the
#                                 town still reads as a town (owner decisions
#                                 2026-12-07).
#
# Unlike the soldiers (bake_marine_surface.py), these keep Meshy's painted
# base-colour texture: the owner chose the gritty, weathered look as a
# deliberate contrast with the Houses' clean brass towns. Textures are cut to
# TEXTURE_PX and written as JPEG to keep the download small on phones.
#
# Clean-up done here, so a re-run from the same sources gives the same file:
#   - the pillbox's barbed-wire coils came out of Meshy as solid grey tubes
#     (a back arc and a front-left arc); they are separate loose parts and are
#     deleted by their bounds (WIRE_BOXES, in the source model's units);
#   - the barricade's texture is pulled to the pillbox's saturation and tint
#     (match_tone), so its sandbags read as the same grey kit, not orange;
#   - the banner's sandbag-and-drum base is cut away below BANNER_CUT of its
#     height, so it can stand on a town's central square; the result is
#     re-grounded at its lowest remaining face.
#
# Local frame of both outputs: one tile is 1 x 1 centred on the origin, ground
# at y = 0, +z faces the camera (the map camera always looks north).
#
# Sources (not checked in; Meshy keeps task outputs only for a limited time):
#   pillbox    image-to-3d 01a24fe6-711a-709b-8c23-8744a82389a4 (t2.5, 5000),
#              retextured by 01a24ff1-ac9f-7099-adf1-59709caac970 (meshy-7)
#   barricade  image-to-3d 01a25015-a410-70ef-b8aa-fd8eb1898821 (t2.5, 1500)
#   checkpoint image-to-3d 01a25015-a794-730d-804d-39a01d148b77 (t2.5, 1500)
#   banner     image-to-3d 01a25015-ac31-7045-9dd8-2f2c50024241 (t2.5, 1500)
#
# Run (Blender 5.x):
#   blender --background --python bake-planetary-defense-camp-models.py -- \
#     <pillbox.glb> <barricade.glb> <checkpoint.glb> <banner.glb> <out-dir>
import math
import os
import sys

import bmesh  # noqa: F401 -- registers bmesh for the edit ops below
import bpy
import numpy as np
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from planetary_defense_banner_fist import repaint_emblems  # noqa: E402

argv = sys.argv[sys.argv.index("--") + 1:]
PILLBOX, BARRICADE, CHECKPOINT, BANNER, OUT_DIR = argv[:5]

TEXTURE_PX = 512
# Loose parts wholly inside one of these (Blender Z-up, source units) are the
# collapsed wire coils: (min x, min y, max x, max y, max z).
WIRE_BOXES = [(-0.43, 0.18, 0.44, 0.48, -0.19), (-0.47, -0.46, -0.27, -0.15, -0.19)]
BANNER_CUT = 0.22
# (source, footprint width or None, height or None, x, y-north, rotation deg).
# Same layout the owner approved in the 2026-12-07 mock-up.
CAMP_LAYOUT = [
    ("pillbox", 0.50, None, 0.0, 0.05, 0.0),
    ("barricade", 0.30, None, -0.05, -0.38, 0.0),
    ("checkpoint", 0.19, None, 0.30, -0.30, -20.0),
]


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def import_meshes(path):
    before = set(bpy.context.scene.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    new = [o for o in bpy.context.scene.objects if o not in before]
    meshes = [o for o in new if o.type == "MESH"]
    bpy.ops.object.select_all(action="DESELECT")
    for o in meshes:
        o.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    # Bake every parent transform into the vertices, then drop the empties.
    bpy.ops.object.parent_clear(type="CLEAR_KEEP_TRANSFORM")
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    for o in new:
        if o.type != "MESH":
            bpy.data.objects.remove(o)
    if len(meshes) > 1:
        bpy.ops.object.join()
    return bpy.context.view_layer.objects.active


def bounds(obj):
    ws = [obj.matrix_world @ v.co for v in obj.data.vertices]
    lo = Vector([min(w[i] for w in ws) for i in range(3)])
    hi = Vector([max(w[i] for w in ws) for i in range(3)])
    return lo, hi


def remove_wire(obj):
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.mesh.separate(type="LOOSE")
    bpy.ops.object.mode_set(mode="OBJECT")
    parts = [o for o in bpy.context.scene.objects if o.type == "MESH"]
    removed = 0
    for part in parts:
        lo, hi = bounds(part)
        if any(lo.x >= b[0] and lo.y >= b[1] and hi.x <= b[2] and hi.y <= b[3] and hi.z <= b[4] for b in WIRE_BOXES):
            bpy.data.objects.remove(part)
            removed += 1
    print("wire parts removed:", removed)
    keep = [o for o in bpy.context.scene.objects if o.type == "MESH"]
    bpy.ops.object.select_all(action="DESELECT")
    for o in keep:
        o.select_set(True)
    bpy.context.view_layer.objects.active = keep[0]
    bpy.ops.object.join()
    return bpy.context.view_layer.objects.active


def cut_below(obj, fraction):
    lo, hi = bounds(obj)
    cut_z = lo.z + (hi.z - lo.z) * fraction
    pole = Vector(((lo.x + hi.x) / 2, (lo.y + hi.y) / 2))
    mesh = obj.data
    bm = bmesh.new()
    bm.from_mesh(mesh)
    # Keep the pole itself (a thin column through the middle) below the cut.
    doomed = [v for v in bm.verts if v.co.z < cut_z and (Vector((v.co.x, v.co.y)) - pole).length > 0.02 * (hi.z - lo.z)]
    bmesh.ops.delete(bm, geom=doomed, context="VERTS")
    # Pole vertices whose faces went with the base are not exported, so drop
    # them here too: place() must ground the lowest exported point, or the
    # banner floats above the town.
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")
    bm.to_mesh(mesh)
    bm.free()


def place(obj, width, height, x, y, rot_deg):
    lo, hi = bounds(obj)
    size = hi - lo
    s = (height / size.z) if height else (width / max(size.x, size.y))
    obj.location -= Vector(((lo.x + hi.x) / 2, (lo.y + hi.y) / 2, lo.z))
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.transform_apply(location=True)
    obj.scale = (s, s, s)
    obj.rotation_euler = (0, 0, math.radians(rot_deg))
    obj.location = (x, y, 0)
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)


def object_images(obj):
    images = []
    for slot in obj.material_slots:
        if slot.material and slot.material.node_tree:
            images += [n.image for n in slot.material.node_tree.nodes if n.type == "TEX_IMAGE" and n.image]
    return images


def match_tone(obj, reference):
    """Pulls obj's texture to the reference's saturation and hue: Meshy
    painted the barricade's sandbags orange-tan beside the grey pillbox."""
    def stats(img):
        w, h = img.size
        px = np.array(img.pixels[:], dtype=np.float32).reshape(h * w, 4)
        rgb = px[px[:, 3] > 0.5][:, :3]
        hi, lo = rgb.max(1), rgb.min(1)
        sat = np.median(np.where(hi > 0, (hi - lo) / np.maximum(hi, 1e-6), 0))
        return px, rgb.mean(0), sat

    _, ref_mean, ref_sat = stats(object_images(reference)[0])
    for img in object_images(obj):
        px, mean, sat = stats(img)
        lum = px[:, :3].mean(1, keepdims=True)
        rgb = lum + (px[:, :3] - lum) * min(1.0, ref_sat / max(sat, 1e-6))
        new_mean = mean.mean() + (mean - mean.mean()) * min(1.0, ref_sat / max(sat, 1e-6))
        # Same brightness, the reference's tint.
        rgb *= (ref_mean / ref_mean.mean()) / (new_mean / new_mean.mean())
        px[:, :3] = np.clip(rgb, 0, 1)
        img.pixels[:] = px.ravel()
        img.update()


def shrink_textures():
    for img in bpy.data.images:
        if img.size[0] > TEXTURE_PX:
            img.scale(TEXTURE_PX, TEXTURE_PX)


def export(path):
    shrink_textures()
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format="GLB",
        export_image_format="JPEG",
        export_jpeg_quality=82,
        export_yup=True,
        export_apply=True,
        export_animations=False,
    )
    tris = sum(len(p.vertices) - 2 for o in bpy.context.scene.objects if o.type == "MESH" for p in o.data.polygons)
    print(f"wrote {path}: {tris} triangles, {os.path.getsize(path)} bytes")


# --- Camp: pillbox (wire removed) + barricade + checkpoint. ---
reset()
sources = {"pillbox": PILLBOX, "barricade": BARRICADE, "checkpoint": CHECKPOINT}
parts = {}
for name, width, height, x, y, rot in CAMP_LAYOUT:
    obj = import_meshes(sources[name])
    if name == "pillbox":
        obj = remove_wire(obj)
    obj.name = name
    place(obj, width, height, x, y, rot)
    parts[name] = obj
match_tone(parts["barricade"], parts["pillbox"])
export(os.path.join(OUT_DIR, "planetary-defense-camp.glb"))

# --- Banner: base cut away, normalised to height 1 (the overlay scales it). ---
reset()
banner = import_meshes(BANNER)
banner.name = "banner"
for img in bpy.data.images:
    repaint_emblems(img)
cut_below(banner, BANNER_CUT)
place(banner, None, 1.0, 0.0, 0.0, 0.0)
export(os.path.join(OUT_DIR, "planetary-defense-banner.glb"))
