# Builds the PLANETARY DEFENSE soldier (popup-marine-planetary-defense-24bone.glb):
# the sentry every Planetary Defense soldier wears -- the patrol on its camps
# (client-map-3d-planetary-defense-overlay.ts), its side of any battle and its
# marches (marineModelFor in popup-marine-gear.ts). A low-tech remnant
# garrison (docs/lore/galactic-lore.md, "Planetary Defense"): riveted steel
# helmet with goggles, a radio backpack with a whip antenna, a high armoured
# collar, riveted chest plate and shoulder guards and knee pads over a dark
# thigh-length field jacket, olive trousers and wrapped boots. The steel
# takes the Planetary Defense armour tint (PLANETARY_DEFENSE_ARMOR_COLOR);
# the cloth renders as its dark shade.
#
# Same pipeline as bake-popup-marine-heavy-model.py -- read its header for
# the rig, the constraint retarget, the grafted standard rifle and the
# Blender 5.x traps -- with three differences:
#
#   - No voxel remesh. The heavy and Lancet sculpts are millions of triangles
#     in hundreds of shells and must be remeshed before they can be
#     decimated (bake_marine_surface.rebuild_game_mesh). This one came out of
#     Meshy's smart-topology model at 6.3k triangles with clean, artist-like
#     edge flow, already about the instance budget: a voxel remesh would
#     throw that topology away for a blobbier copy of the same size. Its only
#     shells are the glTF importer's UV-seam splits, so the body is welded
#     back into one surface, keeps Meshy's own skin weights and is decimated
#     only the last ~900 triangles to the budget (weld_game_mesh).
#   - Colour-only classifier. Meshy's N1 texture model wrote one base-colour
#     map and no metallic map, so unlike the heavy armour there is nothing
#     else to read: the steel (helmet, plates, knee pads, radio pack) is the
#     lighter, greyer surface and the cloth the darker one, once the
#     weathered texture is averaged over the mesh (classify_sentry).
#   - Scaled by the Head joint, not the mesh height: the radio's whip antenna
#     reaches well above the helmet, so fitting the mesh to the standard
#     marine's height would shrink the soldier. The Head joint is put at the
#     standard marine's Head joint height instead, so the two read the same
#     size in a battle.
#
# Like the heavy bake, the clips this writes crumple the body until
# retarget-popup-marine-heavy-clips.py has been run on the output (it also
# adds the Dead clip); run it before shipping. popup-marine-asset.test.ts
# fails a crumpled model.
#
# Source sculpt (not checked in): image-to-image 01a24ff2-29f1-73df-9d94-9cd1c15fc146
# (concept, meshy_output/planetary-defense-concepts-2026-12-07/
# soldier-8c-sentry-short-coat.png), image-to-3d
# 01a24ff2-a5ae-72e0-86e4-c55d21c60ae5 (textured A-pose mesh, N1 texture),
# rigging 01a24ff3-4f58-751a-94be-d2c3e79327ac (height 1.8 m). Meshy keeps
# task outputs only for a limited time; to rebuild after they expire,
# regenerate from the concept the same way.
#
# Run (Blender 5.x, or `python -I` with the bpy wheel), then the retarget:
#   blender --background --python bake-popup-marine-planetary-defense-model.py -- \
#     <meshy-rigged.glb> <popup-marine-titan-24bone.glb> <baked.glb> [bodyTriangleCount]
#   python3 -I retarget-popup-marine-heavy-clips.py \
#     <popup-marine-titan-24bone.glb> <baked.glb> <popup-marine-planetary-defense-24bone.glb>
import os
import sys
import bpy
import bmesh  # after bpy: the bpy wheel only exposes bmesh once bpy is loaded
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from bake_marine_surface import (  # noqa: E402
    GRAPHITE,
    METAL,
    PANEL,
    hsv_columns,
    surface_rgb,
    write_surface_data,
)

argv = sys.argv[sys.argv.index("--") + 1:]
SRC_RIG = argv[0]
CLIP_SOURCE = argv[1]
OUT = argv[2]
# The body's budget; the grafted hand and rifle add ~620 more, so the whole
# soldier lands at the other models' ~6000.
BODY_TRIS = int(argv[3]) if len(argv) > 3 else 5400
# Welds the importer's UV-seam splits: far below any real feature (the
# sculpt is 180 units tall in its own space).
WELD_DISTANCE = 0.01
# Classifier thresholds (see classify_sentry).
STEEL_VALUE = 0.27
STEEL_MAX_SAT = 0.42
BRIGHT_STEEL_VALUE = 0.42
BRIGHT_STEEL_MAX_SAT = 0.22
METAL_GAIN = 1.2
# Neighbour-averaging passes before classifying (see smoothed_over_mesh).
SMOOTH_PASSES = 4
WEAPON_BONE = "RightHand"

# Only the clips the game plays: the battle stances (MARINE_CLIP_NAMES in
# popup-marine-asset.ts) plus PistolWalk for the patrol and the march.
CLIP_NAMES = ["PistolRun", "PistolIdle", "PistolKneelingIdle", "PistolWalk"]


def armature_and_mesh(objects):
    armature = next(o for o in objects if o.type == "ARMATURE")
    meshes = [o for o in objects if o.type == "MESH" and o.find_armature() == armature]
    return armature, meshes


def import_glb(path):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    return [o for o in bpy.data.objects if o not in before]


def bone_rest_frame(arm, bone_name):
    """World-space (head, rotation) of a bone's rest pose; scale dropped."""
    location, rotation, _scale = (arm.matrix_world @ arm.data.bones[bone_name].matrix_local).decompose()
    return location, rotation


bpy.ops.wm.read_factory_settings(use_empty=True)

# --- Clip source: the checked-in standard marine, at its exported scale. ---
src_objects = import_glb(CLIP_SOURCE)
src_armature, src_meshes = armature_and_mesh(src_objects)
src_mesh = src_meshes[0]
clips = {a.name: a for a in bpy.data.actions if a.name in CLIP_NAMES}
missing = [name for name in CLIP_NAMES if name not in clips]
if missing:
    raise SystemExit(f"clip source is missing {missing}")
for action in clips.values():
    action.use_fake_user = True

# --- Target: the Meshy-rigged sentry. ---
new_objects = import_glb(SRC_RIG)
armature, meshes = armature_and_mesh(new_objects)
if len(meshes) != 1:
    raise SystemExit(f"expected one skinned body mesh, found {len(meshes)}")
mesh = meshes[0]
# Meshy's rig export carries a stray unskinned helper sphere; drop it.
for o in new_objects:
    if o.type == "MESH" and o != mesh and o.name in bpy.data.objects:
        bpy.data.objects.remove(o, do_unlink=True)
missing_bones = [b.name for b in src_armature.data.bones if b.name not in armature.data.bones]
if missing_bones:
    raise SystemExit(f"target rig lacks bones {missing_bones} -- not Meshy's 24-bone biped template?")
if armature.animation_data:
    armature.animation_data.action = None

# --- Root-node scale + recentre (an UNAPPLIED armature-object transform, as
# every marine bake does), done BEFORE retargeting so the world-space Hips
# copy lands in final units. Scaled so the Head joint stands at the standard
# marine's Head joint height (see the header), centred on the Hips joint so
# the backpack doesn't push the soldier forward of its spot. ---
src_armature.data.pose_position = "REST"
bpy.context.view_layer.update()
src_ground = min((src_mesh.matrix_world @ v.co).z for v in src_mesh.data.vertices)
src_head_height = (src_armature.matrix_world @ src_armature.data.bones["Head"].head_local).z - src_ground
src_armature.data.pose_position = "POSE"
armature.scale = (1, 1, 1)
armature.location = (0, 0, 0)
armature.rotation_mode = "QUATERNION"
armature.rotation_quaternion = (1, 0, 0, 0)
bpy.context.view_layer.update()
ground = min(v.co.z for v in mesh.data.vertices)
scale = src_head_height / (armature.data.bones["Head"].head_local.z - ground)
hips = armature.data.bones["Hips"].head_local
armature.scale = (scale, scale, scale)
armature.location = (-hips.x * scale, -hips.y * scale, -ground * scale)
bpy.context.view_layer.update()
top = max(v.co.z for v in mesh.data.vertices)
print(f"head joint height {src_head_height:.4f}, root scale {scale:.8f}, overall height {(top - ground) * scale:.4f}")

# --- Retarget each clip: constrain, visual-bake, drop constraints. ---
bpy.context.view_layer.objects.active = armature
bpy.ops.object.mode_set(mode="POSE")
for pbone in armature.pose.bones:
    rot = pbone.constraints.new("COPY_ROTATION")
    rot.target = src_armature
    rot.subtarget = pbone.name
    rot.target_space = "WORLD"
    rot.owner_space = "WORLD"
    if pbone.name == "Hips":
        loc = pbone.constraints.new("COPY_LOCATION")
        loc.target = src_armature
        loc.subtarget = pbone.name
        loc.target_space = "WORLD"
        loc.owner_space = "WORLD"
bpy.ops.object.mode_set(mode="OBJECT")

src_armature.animation_data_create()
baked = []
for name in CLIP_NAMES:
    action = clips[name]
    src_armature.animation_data.action = action
    src_armature.animation_data.action_slot = src_armature.animation_data.action_suitable_slots[0]
    start, end = (int(round(f)) for f in action.frame_range)
    bpy.context.view_layer.objects.active = armature
    bpy.ops.object.select_all(action="DESELECT")
    armature.select_set(True)
    bpy.ops.object.mode_set(mode="POSE")
    bpy.ops.pose.select_all(action="SELECT")
    bpy.ops.nla.bake(
        frame_start=start,
        frame_end=end,
        only_selected=True,
        visual_keying=True,
        clear_constraints=False,
        use_current_action=False,
        bake_types={"POSE"},
    )
    bpy.ops.object.mode_set(mode="OBJECT")
    result = armature.animation_data.action
    result.name = f"{name}__baked"
    result.use_fake_user = True
    # Unique slot name per clip -- shared slot names make the exporter bake
    # every clip as the same data (see the standard bake script).
    for slot in result.slots:
        slot.name_display = f"{name}Pose"
    armature.animation_data.action = None
    baked.append((name, result))
    print(f"retargeted {name}: frames {start}-{end}")

for pbone in armature.pose.bones:
    for constraint in list(pbone.constraints):
        pbone.constraints.remove(constraint)
src_armature.animation_data.action = None


def weld_game_mesh(source_mesh, target_tris):
    """A welded, lightly decimated copy of `source_mesh` that keeps its own
    skin weights (Decimate's collapse interpolates vertex groups). The source
    stays in place for texture sampling; the caller removes it. Built in the
    REST pose, for the reason rebuild_game_mesh gives."""
    armature.data.pose_position = "REST"
    bpy.context.view_layer.update()
    game = source_mesh.copy()
    game.data = source_mesh.data.copy()
    bpy.context.collection.objects.link(game)
    bm = bmesh.new()
    bm.from_mesh(game.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=WELD_DISTANCE)
    bm.to_mesh(game.data)
    bm.free()
    tris = sum(len(p.vertices) - 2 for p in game.data.polygons)
    armature_mods = [m for m in game.modifiers if m.type == "ARMATURE"]
    for modifier in armature_mods:
        game.modifiers.remove(modifier)
    bpy.context.view_layer.objects.active = game
    decimate = game.modifiers.new(name="Decimate", type="DECIMATE")
    decimate.ratio = min(1.0, target_tris / max(1, tris))
    bpy.ops.object.modifier_apply(modifier=decimate.name)
    print(f"welded body {len(source_mesh.data.vertices)} -> {len(game.data.vertices)} verts, "
          f"tris {tris} -> {sum(len(p.vertices) - 2 for p in game.data.polygons)}")
    skin = game.modifiers.new(name="Armature", type="ARMATURE")
    skin.object = armature
    game.data.materials.clear()
    armature.data.pose_position = "POSE"
    bpy.context.view_layer.update()
    return game


def smoothed_over_mesh(game_mesh, columns):
    """`columns` (n, k) averaged with each vertex's edge neighbours
    SMOOTH_PASSES times. The texture is heavily weathered -- rust streaks,
    grime, painted-on shading -- so a single vertex's colour flips between
    "steel" and "cloth" from one vertex to the next; thresholding the raw
    reads paints the body in blotches. Averaging over the mesh first lets
    each part's overall brightness decide its class."""
    edges = np.array([e.vertices[:] for e in game_mesh.data.edges])
    count = len(game_mesh.data.vertices)
    degree = np.bincount(edges.ravel(), minlength=count).astype(np.float32)[:, None] + 1.0
    values = columns.astype(np.float32)
    for _ in range(SMOOTH_PASSES):
        total = values.copy()
        np.add.at(total, edges[:, 0], values[edges[:, 1]])
        np.add.at(total, edges[:, 1], values[edges[:, 0]])
        values = total / degree
    return values


def classify_sentry(game_mesh, rgb):
    """Measured on this sculpt's texture: everything is a weathered brown
    (hue ~15-50) at low brightness, so hue says little. The riveted steel --
    helmet, chest and shoulder plates, knee pads, the radio pack -- is the
    lighter, greyer surface (value above STEEL_VALUE once smoothed); the
    jacket, trousers, boots and the high collar (painted dark) sit below it,
    as does the most saturated rust-orange leather (sat above
    STEEL_MAX_SAT). The face and hands are light enough to read as steel and
    take the tint too -- acceptable at battle zoom. The brightest
    near-neutral raw reads on the steel -- scuffed edges, rivets -- are bare
    metal. The goggle lenses are the same brown as the helmet in this
    texture, so there is no glow."""
    _hue, raw_sat, raw_value = hsv_columns(rgb)
    sat, value = smoothed_over_mesh(game_mesh, np.stack([raw_sat, raw_value], axis=1)).T
    print("smoothed value percentiles 10/25/50/75/90:", np.percentile(value, [10, 25, 50, 75, 90]).round(3),
          "sat:", np.percentile(sat, [10, 25, 50, 75, 90]).round(3))
    classes = np.full(len(rgb), GRAPHITE)
    classes[(value > STEEL_VALUE) & (sat < STEEL_MAX_SAT)] = PANEL
    steel = classes == PANEL
    classes[steel & (raw_value > BRIGHT_STEEL_VALUE) & (raw_sat < BRIGHT_STEEL_MAX_SAT)] = METAL
    return classes


def graft_weapon(game_mesh):
    """Appends the standard marine's RightHand shell (hand + rifle) to
    `game_mesh`, skinned fully to RightHand, at the same place in this rig's
    RightHand rest frame as in the standard marine's. Returns how many
    vertices were added (they are the last ones in the mesh)."""
    for arm in (src_armature, armature):
        arm.data.pose_position = "REST"
    bpy.context.view_layer.update()
    hand = src_mesh.vertex_groups[WEAPON_BONE].index
    dominant = {
        v.index
        for v in src_mesh.data.vertices
        if v.groups and max(v.groups, key=lambda g: g.weight).group == hand
    }
    faces = [p.vertices[:] for p in src_mesh.data.polygons if all(i in dominant for i in p.vertices)]
    used = sorted({i for f in faces for i in f})
    src_head, src_rot = bone_rest_frame(src_armature, WEAPON_BONE)
    dst_head, dst_rot = bone_rest_frame(armature, WEAPON_BONE)
    to_mesh = game_mesh.matrix_world.inverted()
    bm = bmesh.new()
    bm.from_mesh(game_mesh.data)
    deform = bm.verts.layers.deform.verify()
    group = game_mesh.vertex_groups[WEAPON_BONE].index
    added = {}
    for i in used:
        world = src_mesh.matrix_world @ src_mesh.data.vertices[i].co
        in_hand = src_rot.inverted() @ (world - src_head)
        vert = bm.verts.new(to_mesh @ (dst_head + dst_rot @ in_hand))
        vert[deform][group] = 1.0
        added[i] = vert
    for face in faces:
        try:
            bm.faces.new([added[i] for i in face])
        except ValueError:
            pass  # duplicate face in the source shell
    bm.to_mesh(game_mesh.data)
    bm.free()
    game_mesh.data.update()
    for arm in (src_armature, armature):
        arm.data.pose_position = "POSE"
    bpy.context.view_layer.update()
    return len(used)


# --- Build the game mesh, read the surface, graft the rifle, then drop the
# source. ---
game_mesh = weld_game_mesh(mesh, BODY_TRIS)
surface = surface_rgb(game_mesh, mesh)
surface_classes = classify_sentry(game_mesh, surface)
grafted = graft_weapon(game_mesh)
print(f"grafted {grafted} rifle/hand verts onto {WEAPON_BONE}")
surface = np.vstack([surface, np.zeros((grafted, 3), np.float32)])
surface_classes = np.concatenate([surface_classes, np.full(grafted, GRAPHITE)])
bpy.data.objects.remove(mesh, do_unlink=True)
game_mesh.name = "char1"
write_surface_data(game_mesh, surface, surface_classes, metal_gain=METAL_GAIN)
print(f"total tris {sum(len(p.vertices) - 2 for p in game_mesh.data.polygons)}")

# Remove the clip source entirely so only the new rig's actions export.
for o in src_objects:
    if o.name in bpy.data.objects:
        bpy.data.objects.remove(o, do_unlink=True)
for action in list(bpy.data.actions):
    if action not in [a for _, a in baked]:
        action.use_fake_user = False
        bpy.data.actions.remove(action)
for name, action in baked:
    action.name = name
# The game and its asset tests find the rig's root node by the standard
# marine's name -- free only now the clip source is gone.
armature.name = "Armature"

# Bind every clip to this armature's own slot (see the standard bake's
# binding loop for why each one must be bound once).
for name, action in baked:
    armature.animation_data.action = action
    armature.animation_data.action_slot = armature.animation_data.action_suitable_slots[0]
armature.animation_data.action = None

# --- Export. ---
bpy.ops.object.select_all(action="DESELECT")
game_mesh.select_set(True)
armature.select_set(True)
bpy.context.view_layer.objects.active = armature
bpy.ops.export_scene.gltf(
    filepath=OUT,
    export_format="GLB",
    use_selection=True,
    export_apply=False,
    export_skins=True,
    export_yup=True,
    export_vertex_color="ACTIVE",
    export_normals=True,
    export_texcoords=False,
    export_materials="NONE",
    export_animations=True,
    export_animation_mode="ACTIONS",
    export_attributes=True,
)
print("wrote", OUT)
