# Builds the VOID LEGION soldier (popup-marine-void-legion-24bone.glb): the
# waystation "ancillaries-void-plate" look (docs/cosmetics.md, "Found in
# waystations"). A void trooper of the aether age: matte black plate lit by
# aether-cyan seams, an angular helmet with a V-shaped visor slit and a
# swept-back crest, faceted pauldrons with swept-back fins, a backpack
# emitter ring with two radiator vanes, bracers and greaves, and an energy
# rifle with glowing coils. The House colour stays on clear plates: the
# breastplate, the pauldrons and their fins, the crest and the thigh plates.
#
# With --titan it builds the Void Legion in titanium plate
# (popup-marine-void-legion-titan-24bone.glb) on the heavy armour instead: a
# squad whose House runs a Titanium Weapons Factory must still read as heavy
# armour (docs/gdd.md §8), so that one keeps the heavy armour's bulk and its
# bare titanium edging under the same kit.
#
# How: not a new Meshy sculpt (task creation on the owner's Meshy plan was
# refused on 2026-12-23), but a kit built onto the checked-in soldier. Every
# piece is a faceted shell from void_legion_kit.py, rigid on ONE bone, sized
# from the base mesh's own rest-pose regions; the base's own rifle is cut off
# at the fist and replaced. The base's surface is reclassified (black plate,
# House plates, dark undersuit, titanium edging), and the result is written
# with bake_marine_surface.py's COLOR_0 + _MASK, so the game's marine shader
# (popup-marine-material.ts) needs nothing new: the black plate is
# near-black bare metal, the lights are glow.
#
# The clips are NOT re-exported. Blender writes only the new mesh, skinned
# to the base's unmoved armature, and splice_marine_mesh.py puts that mesh
# into the base .glb, keeping its rig, inverse bind matrices and clips byte
# for byte. Because the kit rides the base's own bones, no retarget is needed
# and every clip plays exactly as on the base.
#
# Run (`python -I` with the bpy wheel, or Blender 5.x):
#   python -I bake-popup-marine-void-legion-model.py -- \
#     <popup-marine-titan-24bone.glb> <out.glb>
#   python -I bake-popup-marine-void-legion-model.py -- \
#     <popup-marine-heavy-24bone.glb> <out.glb> --titan
import os
import sys
import tempfile

import bpy
import bmesh  # after bpy: the bpy wheel only exposes bmesh once bpy is loaded
import numpy as np
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from bake_marine_surface import GRAPHITE, METAL, PANEL, write_surface_data  # noqa: E402
from splice_marine_mesh import splice  # noqa: E402
from void_legion_kit import VOID_BLACK, Body  # noqa: E402
from void_legion_parts import build_kit  # noqa: E402

argv = sys.argv[sys.argv.index("--") + 1:]
TITAN = "--titan" in argv
argv = [a for a in argv if a != "--titan"]
BASE = argv[0]
OUT = argv[1]
# The clips the game plays (MARINE_CLIP_NAMES in popup-marine-asset.ts, plus
# PistolWalk for the muster-transit march).
KEEP_CLIPS = ["PistolIdle", "PistolKneelingIdle", "PistolRun", "PistolWalk", "Dead"]
WEAPON_BONE = "RightHand"
# The base's own rifle: every vertex fully on RightHand farther from the
# hand bone's head than this (a fraction of the height) along the hand. The
# fist is closer; the new rifle's receiver covers the cut.
RIFLE_CUT = 0.06
HANDS_AND_FEET = ("LeftHand", "RightHand", "LeftFoot", "RightFoot", "LeftToeBase", "RightToeBase")
# On the heavy armour, the bare titanium edging (its _MASK.x).
TITAN_EDGE = 0.5

bpy.ops.wm.read_factory_settings(use_empty=True)
before = set(bpy.data.objects)
bpy.ops.import_scene.gltf(filepath=BASE)
objects = [o for o in bpy.data.objects if o not in before]
armature = next(o for o in objects if o.type == "ARMATURE")
mesh = next(o for o in objects if o.type == "MESH" and o.find_armature() == armature)
for o in objects:
    if o.type == "MESH" and o != mesh:
        bpy.data.objects.remove(o, do_unlink=True)
if armature.animation_data:
    armature.animation_data.action = None
armature.data.pose_position = "REST"
bpy.context.view_layer.update()


def base_surface(obj):
    """Per-vertex (sRGB colour as stored, metal mask) of the base mesh."""
    data = obj.data
    rgb = np.zeros((len(data.vertices), 3), np.float32)
    col = data.color_attributes.active_color
    for loop in data.loops:
        rgb[loop.vertex_index] = col.data[loop.index].color_srgb[:3]
    metal = np.zeros(len(data.vertices), np.float32)
    if "_MASK" in data.attributes:
        metal = np.array([d.vector[0] for d in data.attributes["_MASK"].data], np.float32)
    return rgb, metal


def cut_rifle(obj):
    """Deletes the base rifle (see RIFLE_CUT). Returns how many vertices went."""
    hand_head, hand_rot = (armature.matrix_world @ armature.data.bones[WEAPON_BONE].matrix_local).decompose()[:2]
    group = obj.vertex_groups[WEAPON_BONE].index
    height = max(v.co.z for v in obj.data.vertices) - min(v.co.z for v in obj.data.vertices)
    height *= obj.matrix_world.to_scale().z
    along_hand = hand_rot @ Vector((0, 1, 0))
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    deform = bm.verts.layers.deform.verify()
    doomed = []
    for v in bm.verts:
        w = v[deform].get(group, 0.0)
        if w > 0.99 and (obj.matrix_world @ v.co - hand_head).dot(along_hand) > RIFLE_CUT * height:
            doomed.append(v)
    bmesh.ops.delete(bm, geom=doomed, context="VERTS")
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.update()
    return len(doomed)


print(f"cut the base rifle: {cut_rifle(mesh)} verts")
rgb, metal = base_surface(mesh)
body = Body(mesh, armature)
classes = np.full(len(rgb), METAL)
colours = np.tile(np.array(VOID_BLACK, np.float32), (len(rgb), 1))
classes[body.region(*HANDS_AND_FEET)] = GRAPHITE
if TITAN:
    # The heavy armour's own stacked pauldrons ride the upper arms and stand
    # out past the kit's: they carry the House colour instead.
    for arm in ("LeftArm", "RightArm"):
        top = body.region(arm) & (body.co[:, 2] > body.head(arm)[2] - 0.02 * body.height)
        classes[top] = PANEL
    edge = metal > TITAN_EDGE
    classes[edge] = METAL
    colours[edge] = rgb[edge]
    print(f"titanium edging verts {int(edge.sum())}")

parts = build_kit(body, titan=TITAN)
base_count = len(rgb)

# --- One object per part, rigid on its bone, joined into the base mesh. ---
part_objects = []
for i, part in enumerate(parts):
    data = bpy.data.meshes.new(f"kit{i}")
    data.from_pydata(part.verts, [], part.faces)
    for poly in data.polygons:
        poly.use_smooth = False
    obj = bpy.data.objects.new(f"kit{i}", data)
    bpy.context.collection.objects.link(obj)
    obj.vertex_groups.new(name=part.bone).add(list(range(len(part.verts))), 1.0, "REPLACE")
    part_objects.append(obj)
    classes = np.concatenate([classes, part.classes])
    colours = np.vstack([colours, part.rgb])
bpy.ops.object.select_all(action="DESELECT")
for obj in part_objects:
    obj.select_set(True)
mesh.select_set(True)
bpy.context.view_layer.objects.active = mesh
bpy.ops.object.join()
if len(mesh.data.vertices) != len(classes):
    raise SystemExit(f"join reordered vertices: {len(mesh.data.vertices)} vs {len(classes)} classes")
tris = sum(len(p.vertices) - 2 for p in mesh.data.polygons)
print(f"kit: {len(parts)} parts, {len(classes) - base_count} verts; mesh now {len(classes)} verts, {tris} triangles")
for layer in list(mesh.data.uv_layers):
    mesh.data.uv_layers.remove(layer)
if "_MASK" in mesh.data.attributes:
    mesh.data.attributes.remove(mesh.data.attributes["_MASK"])
write_surface_data(mesh, colours, classes)
mesh.data.materials.clear()

# --- Export the mesh on the unmoved armature, then splice it into the base. ---
mesh_glb = os.path.join(tempfile.mkdtemp(), "void-legion-mesh.glb")
bpy.ops.object.select_all(action="DESELECT")
mesh.select_set(True)
armature.select_set(True)
bpy.context.view_layer.objects.active = armature
bpy.ops.export_scene.gltf(
    filepath=mesh_glb,
    export_format="GLB",
    use_selection=True,
    export_apply=False,
    export_skins=True,
    export_yup=True,
    export_vertex_color="ACTIVE",
    export_normals=True,
    export_texcoords=False,
    export_materials="NONE",
    export_animations=False,
    export_attributes=True,
)
splice(BASE, mesh_glb, OUT, KEEP_CLIPS)
