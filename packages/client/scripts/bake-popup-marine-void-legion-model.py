# Builds the VOID LEGION soldier (popup-marine-void-legion-24bone.glb): the
# "ancillaries-void-plate" look (docs/cosmetics.md, "The Void Legion"). A
# void trooper of the aether age in matte black plate edged in polished
# trim, with recessed panel lines, the House colour on its breastplate,
# pauldrons, crest and thigh plates, and a few thin aether-cyan lights.
#
# With --titan it builds the Void Legion in titanium plate
# (popup-marine-void-legion-titan-24bone.glb) on the heavy armour instead: a
# squad whose House runs a Titanium Weapons Factory must still read as heavy
# armour (docs/gdd.md §8), so that one keeps the heavy armour's bulk and its
# bare titanium edging under the same armour.
#
# How (Meshy refused new tasks on the owner's plan, 2026-12-23):
#   1. The checked-in soldier is imported; its rifle is cut off at the fist.
#   2. The left palm and world up are read off the base's own aiming clips,
#      in the right hand's frame, so the new rifle's foregrip lands in the
#      supporting hand and the rifle is the right way up.
#   3. The armour is built piece by piece (void_legion_parts.py,
#      void_legion_rifle.py; shell tools in void_legion_kit.py).
#   4. void_legion_finish.py drops the base faces hidden inside the armour
#      and the remesh webs that tear in the clips,
#      skins every plate to the body (smoothed body weights, at most four
#      bones), and bakes occlusion, panel lines, trim and the matte/polished
#      split into COLOR_0 and _MASK -- what the marine shader already reads.
#   5. Blender writes only the new mesh, skinned to the base's unmoved
#      armature, and splice_marine_mesh.py puts it into the base .glb,
#      keeping its rig, inverse bind matrices and clips byte for byte. No
#      retarget: every clip plays exactly as on the base.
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
from splice_marine_mesh import splice  # noqa: E402
from void_legion_finish import STYLES, bake_ao, corner_colour, cull_hidden, limit_weights, skin_weights, torn_faces  # noqa: E402
from void_legion_kit import HOUSE, PLATE, TRIM, UNDER, Body  # noqa: E402
from void_legion_parts import backpack, helmet, limbs, shoulders, torso  # noqa: E402
from void_legion_rifle import rifle  # noqa: E402

argv = sys.argv[sys.argv.index("--") + 1:]
TITAN = "--titan" in argv
argv = [a for a in argv if a != "--titan"]
BASE, OUT = argv[0], argv[1]
# The clips the game plays (MARINE_CLIP_NAMES in popup-marine-asset.ts, plus
# PistolWalk for the muster-transit march).
KEEP_CLIPS = ["PistolIdle", "PistolKneelingIdle", "PistolRun", "PistolWalk", "Dead"]
AIM_CLIPS = ["PistolIdle", "PistolKneelingIdle"]
# The base's own rifle: every vertex fully on RightHand farther along the
# hand than this (a fraction of the height); the fist is closer.
RIFLE_CUT = 0.06
# The left palm: this far (fraction of H) along the hand bone from the wrist.
PALM_REACH = 0.045
TITAN_EDGE = 0.5
# The heavy armour's bare titanium edging, dulled so it reads as worn
# titanium on black plate rather than chrome.
TITAN_DULL = 0.62

bpy.ops.wm.read_factory_settings(use_empty=True)
before = set(bpy.data.objects)
bpy.ops.import_scene.gltf(filepath=BASE)
objects = [o for o in bpy.data.objects if o not in before]
armature = next(o for o in objects if o.type == "ARMATURE")
mesh = next(o for o in objects if o.type == "MESH" and o.find_armature() == armature)
for o in objects:
    if o.type == "MESH" and o != mesh:
        bpy.data.objects.remove(o, do_unlink=True)
H = (max(v.co.z for v in mesh.data.vertices) - min(v.co.z for v in mesh.data.vertices)) * mesh.matrix_world.to_scale().z


def aim_frame():
    """(left palm, world up) in the RightHand bone's frame over the aiming
    clips, palm in units of H."""
    palms, ups = [], []
    for name in AIM_CLIPS:
        action = bpy.data.actions[name]
        armature.animation_data.action = action
        armature.animation_data.action_slot = armature.animation_data.action_suitable_slots[0]
        start, end = action.frame_range
        bpy.context.scene.frame_set(int((start + end) / 2))
        bpy.context.view_layer.update()
        rh = armature.matrix_world @ armature.pose.bones["RightHand"].matrix
        lh = armature.matrix_world @ armature.pose.bones["LeftHand"].matrix
        inv = rh.to_3x3().normalized().transposed()
        palm = lh.translation + lh.to_3x3().normalized() @ Vector((0, PALM_REACH * H, 0))
        palms.append(np.array(inv @ (palm - rh.translation)) / H)
        ups.append(np.array(inv @ Vector((0, 0, 1))))
    armature.animation_data.action = None
    return np.mean(palms, axis=0), ups[0]


palm, up = aim_frame()
print(f"left palm in the hand frame {palm.round(3)}, up {up.round(3)}")
armature.data.pose_position = "REST"
bpy.context.view_layer.update()


def cut_rifle(obj):
    hand_head, hand_rot = (armature.matrix_world @ armature.data.bones["RightHand"].matrix_local).decompose()[:2]
    along = hand_rot @ Vector((0, 1, 0))
    group = obj.vertex_groups["RightHand"].index
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    deform = bm.verts.layers.deform.verify()
    doomed = [v for v in bm.verts if v[deform].get(group, 0.0) > 0.99
              and (obj.matrix_world @ v.co - hand_head).dot(along) > RIFLE_CUT * H]
    bmesh.ops.delete(bm, geom=doomed, context="VERTS")
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.update()
    return len(doomed)


print(f"cut the base rifle: {cut_rifle(mesh)} verts")
torn = torn_faces(mesh, armature, KEEP_CLIPS, H)
print(f"base faces that tear in the clips: {len(torn)}")
data = mesh.data
body = Body(mesh, armature)
bones = [b.name for b in armature.data.bones]
bone_index = {name: i for i, name in enumerate(bones)}
groups = {g.index: g.name for g in mesh.vertex_groups}
body_w = np.zeros((len(data.vertices), len(bones)))
for v in data.vertices:
    for g in v.groups:
        if groups[g.group] in bone_index:
            body_w[v.index, bone_index[groups[g.group]]] = g.weight
body_w = limit_weights(body_w)
body_rgb = np.zeros((len(data.vertices), 3))
col = data.color_attributes.active_color
for loop in data.loops:
    body_rgb[loop.vertex_index] = col.data[loop.index].color_srgb[:3]
# What shows of the base body between the plates is the undersuit; on the
# heavy armour it is plate already.
body_style = np.full(len(data.vertices), PLATE if TITAN else UNDER)
if TITAN and "_MASK" in data.attributes:
    edge = np.array([d.vector[0] for d in data.attributes["_MASK"].data]) > TITAN_EDGE
    body_style[edge] = TRIM
    body_rgb[edge] *= TITAN_DULL
    print(f"titanium edging verts {int(edge.sum())}")
    for arm in ("LeftArm", "RightArm"):
        body_style[body.region(arm) & ~edge & (body.co[:, 2] > body.head(arm)[2] - 0.02 * H)] = HOUSE

parts = helmet(body) + shoulders(body) + torso(body) + backpack(body) + limbs(body) + rifle(body, TITAN, palm, up)
polys = [list(p.vertices) for p in data.polygons]
kept = [i for i in cull_hidden(body.co, polys, parts, H) if i not in torn]
print(f"armour: {len(parts)} pieces; culled {len(polys) - len(kept)} of {len(polys)} hidden body faces")
family = {b.name: [b.name] + ([b.parent.name] if b.parent else []) + [c.name for c in b.children]
          for b in armature.data.bones}
kit_w = skin_weights(parts, body.co, body_w, body.bone, H, bone_index, family)
for part in parts:
    print(f"  {part.bone:14s} {sum(len(f) - 2 for f in part.faces):4d} tris")

# --- Assemble: kept body faces (smooth, shared verts) + armour faces (flat,
# one set of verts per face so each face carries its own style). ---
used = sorted({v for i in kept for v in polys[i]})
remap = {old: new for new, old in enumerate(used)}
verts = [Vector(body.co[i]) for i in used]
weights = [body_w[i] for i in used]
vstyle = [int(body_style[i]) for i in used]
vrgb = [body_rgb[i] for i in used]
faces = [[remap[v] for v in polys[i]] for i in kept]
smooth = [True] * len(faces)
offset = 0
rng = np.random.default_rng(7)
wear = [0.0] * len(verts)
for part in parts:
    for f, style in zip(part.faces, part.styles):
        start = len(verts)
        for i in f:
            verts.append(part.verts[i])
            weights.append(kit_w[offset + i])
            vstyle.append(style)
            vrgb.append(None)
        w = float(rng.uniform(-0.15, 0.35)) if style == TRIM else 0.0
        wear += [w] * len(f)
        faces.append(list(range(start, start + len(f))))
        smooth.append(False)
    offset += len(part.verts)
weights = limit_weights(np.array(weights))

new = bpy.data.meshes.new("char1")
to_local = mesh.matrix_world.inverted()
new.from_pydata([to_local @ v for v in verts], [], faces)
new.update()
for poly, s in zip(new.polygons, smooth):
    poly.use_smooth = s
new.update()
world_normals = [np.array((mesh.matrix_world.to_3x3() @ v.normal).normalized()[:]) for v in new.vertices]
face_normals = [np.array((mesh.matrix_world.to_3x3() @ p.normal).normalized()[:]) for p in new.polygons]
point_normal = list(world_normals)
for poly, s in zip(new.polygons, smooth):
    if not s:
        for v in poly.vertices:
            point_normal[v] = face_normals[poly.index]
ao = bake_ao([np.array(v[:]) for v in verts], point_normal, [v[:] for v in verts], faces, H)

mesh.data = new
mesh.vertex_groups.clear()
vg = [mesh.vertex_groups.new(name=name) for name in bones]
for i, row in enumerate(weights):
    for j in np.nonzero(row)[0]:
        vg[j].add([i], float(row[j]), "REPLACE")
vcol = new.vertex_colors.new(name="Col")
colours = [corner_colour(s, a, rgb if s == TRIM and rgb is not None else None, w) for s, a, rgb, w in zip(vstyle, ao, vrgb, wear)]
for loop in new.loops:
    vcol.data[loop.index].color = (*colours[loop.vertex_index], 1.0)
mask = new.attributes.new(name="_MASK", type="FLOAT_VECTOR", domain="POINT")
for i, s in enumerate(vstyle):
    _rgb, mx, my = STYLES[s]
    mask.data[i].vector = (mx, my, 0.0)
tris = sum(len(p.vertices) - 2 for p in new.polygons)
share = np.bincount(vstyle, minlength=6) / len(vstyle)
print(f"mesh: {len(verts)} verts, {tris} triangles; style shares {share.round(2)}")

mesh_glb = os.path.join(tempfile.mkdtemp(), "void-legion-mesh.glb")
bpy.ops.object.select_all(action="DESELECT")
mesh.select_set(True)
armature.select_set(True)
bpy.context.view_layer.objects.active = armature
bpy.ops.export_scene.gltf(
    filepath=mesh_glb, export_format="GLB", use_selection=True, export_apply=False, export_skins=True,
    export_yup=True, export_vertex_color="ACTIVE", export_normals=True, export_texcoords=False,
    export_materials="NONE", export_animations=False, export_attributes=True,
)
splice(BASE, mesh_glb, OUT, KEEP_CLIPS)
