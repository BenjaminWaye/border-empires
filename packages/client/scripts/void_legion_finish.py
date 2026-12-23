# Turns the Void Legion's base body plus its armour (void_legion_parts.py,
# void_legion_rifle.py) into one skinned, surface-baked game mesh, for
# bake-popup-marine-void-legion-model.py.
#
#   cull_hidden    drops every base-body face fully inside an armour shell:
#                  hidden geometry costs triangles and pokes through the
#                  plate once the two deform a little differently.
#   torn_faces     finds the base faces that tear in the clips: the remesh
#                  left webs joining the hands to the hips, which stretch
#                  into dark spikes once the arms move.
#   skin_weights   gives every armour vertex the body's skin weights round
#                  it, smoothed (a Gaussian over STIFF/SOFT of H), so a plate
#                  bends with the joint under it as ONE hard piece instead of
#                  creasing or cutting in; RIGID pieces stay fully on their
#                  bone. At most four bones per vertex, summing to 1.
#   bake_ao        ambient occlusion per face corner, from rays against the
#                  whole rest-pose mesh.
#   STYLES         how each face style reaches the marine shader
#                  (popup-marine-material.ts) through the existing COLOR_0
#                  and _MASK, so the shader needs nothing new:
#                    PLATE   near-black gunmetal, _MASK.x 0.45: a matte,
#                            mostly non-reflective black
#                    TRIM    polished gunmetal, _MASK.x 1: chamfers and
#                            edging that catch the light, with a little wear
#                    RECESS  darker, _MASK.x 0.3: panel-line walls
#                    HOUSE   the House colour (COLOR_0 grey = team share)
#                    GLOW    aether cyan, _MASK.y 1
#                    UNDER   the matte undersuit between the plates: near
#                            black, faintly House-tinted
#                  COLOR_0 is multiplied by the baked occlusion everywhere
#                  but on the lights; the House colour keeps its hue.
import math

import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

from void_legion_kit import GLOW_STYLE, HOUSE, PLATE, RECESS, RIGID, TRIM, UNDER

# style -> (sRGB colour or None for the House share, _MASK.x, _MASK.y)
STYLES = {
    PLATE: ((0.075, 0.08, 0.092), 0.45, 0.0),
    TRIM: ((0.34, 0.36, 0.4), 1.0, 0.0),
    RECESS: ((0.03, 0.032, 0.036), 0.3, 0.0),
    HOUSE: (None, 0.0, 0.0),
    GLOW_STYLE: ((0.373, 0.847, 1.0), 0.0, 1.0),
    UNDER: (None, 0.0, 0.0),
}
HOUSE_SHARE = 0.95
UNDER_SHARE = 0.07
AO_RAYS = 20
AO_REACH = 0.12  # of H
AO_STRENGTH = 0.7
CULL_MARGIN = 0.004  # of H, inside the shell's planes


def cull_hidden(body_co, polys, parts, height):
    """Indices of the base polygons to keep."""
    shells = [p.planes for p in parts if p.planes is not None]
    co = np.asarray(body_co)
    inside = np.zeros(len(co), bool)
    for normals, offsets in shells:
        inside |= np.all(co @ normals.T - offsets < -CULL_MARGIN * height, axis=1)
    return [i for i, poly in enumerate(polys) if not all(inside[v] for v in poly)]


TEAR = 0.03  # of H: how far a base edge may stretch in a clip


def torn_faces(obj, armature, clips, height, samples=8):
    """Indices of `obj`'s polygons with an edge that stretches more than
    TEAR x H in any of `clips` (sampled `samples` times each)."""
    import bpy

    def posed():
        bpy.context.view_layer.update()
        evaluated = obj.evaluated_get(bpy.context.evaluated_depsgraph_get())
        m = evaluated.to_mesh()
        co = np.array([v.co[:] for v in m.vertices])
        evaluated.to_mesh_clear()
        return co @ np.array(obj.matrix_world.to_3x3()).T

    edges = np.array([e.vertices[:] for e in obj.data.edges])
    armature.data.pose_position = "REST"
    rest = posed()
    length = np.linalg.norm(rest[edges[:, 0]] - rest[edges[:, 1]], axis=1)
    grow = np.zeros(len(edges))
    armature.data.pose_position = "POSE"
    for name in clips:
        action = bpy.data.actions[name]
        armature.animation_data.action = action
        armature.animation_data.action_slot = armature.animation_data.action_suitable_slots[0]
        start, end = action.frame_range
        for f in np.linspace(start, end, samples):
            bpy.context.scene.frame_set(int(round(f)))
            co = posed()
            grow = np.maximum(grow, np.linalg.norm(co[edges[:, 0]] - co[edges[:, 1]], axis=1) - length)
    armature.animation_data.action = None
    armature.data.pose_position = "REST"
    bpy.context.view_layer.update()
    torn = {tuple(sorted(e)) for e, g in zip(edges.tolist(), grow) if g > TEAR * height}
    return {p.index for p in obj.data.polygons if any(tuple(sorted(k)) in torn for k in p.edge_keys)}


def skin_weights(parts, body_co, body_weights, body_bone, height, bone_index, family):
    """(n_kit_verts, n_bones) weights for every part vertex, in part order.

    A skinned piece takes a Gaussian average (sigma = its stiffness x H) of
    the skin weights of the body vertices on its anchor bone's family (the
    bone, its parent and its children). That is a smooth function of
    position, so pieces that touch -- a plate and the light laid on it --
    move as one, and a plate bends with the joint under it without creasing."""
    co = np.asarray(body_co)
    out = []
    for part in parts:
        pts = np.array([v[:] for v in part.verts])
        w = np.zeros((len(pts), body_weights.shape[1]))
        if part.stiffness == RIGID:
            w[:, bone_index[part.bone]] = 1.0
            out.append(w)
            continue
        near = np.isin(body_bone, family[part.bone])
        src, src_w = co[near], body_weights[near]
        d2 = ((pts[:, None, :] - src[None, :, :]) ** 2).sum(-1)
        sigma = part.stiffness * height
        # Normalise against the nearest source so far pieces still get weight.
        kernel = np.exp(-(d2 - d2.min(axis=1, keepdims=True)) / (2 * sigma * sigma))
        out.append(kernel @ src_w / kernel.sum(axis=1, keepdims=True))
    return np.vstack(out) if out else np.zeros((0, body_weights.shape[1]))


def limit_weights(w, count=4):
    """Keep the `count` largest influences per vertex and normalise."""
    w = np.array(w, float)
    if w.shape[1] > count:
        cut = np.argsort(w, axis=1)[:, :-count]
        np.put_along_axis(w, cut, 0.0, axis=1)
    w[w < 1e-3] = 0.0
    total = w.sum(axis=1, keepdims=True)
    return w / np.where(total > 0, total, 1.0)


def _hemisphere(n):
    """Fixed cosine-weighted directions about +z."""
    golden = math.pi * (3 - math.sqrt(5))
    dirs = []
    for i in range(n):
        r = math.sqrt((i + 0.5) / n)
        a = i * golden
        dirs.append((r * math.cos(a), r * math.sin(a), math.sqrt(max(0.0, 1 - r * r))))
    return np.array(dirs)


def bake_ao(points, normals, all_co, all_faces, height):
    """Occlusion factor (1 = open) at each point with its normal."""
    bvh = BVHTree.FromPolygons([Vector(c) for c in all_co], all_faces)
    dirs = _hemisphere(AO_RAYS)
    reach = AO_REACH * height
    out = np.ones(len(points))
    for k, (p, n) in enumerate(zip(points, normals)):
        n = Vector(n).normalized()
        t = n.orthogonal().normalized()
        b = n.cross(t)
        origin = Vector(p) + n * (0.002 * height)
        hits = 0
        for dx, dy, dz in dirs:
            if bvh.ray_cast(origin, t * dx + b * dy + n * dz, reach)[0] is not None:
                hits += 1
        out[k] = 1.0 - AO_STRENGTH * hits / AO_RAYS
    return out


def corner_colour(style, ao, base_rgb=None, wear=0.0):
    """sRGB COLOR_0 for one face corner."""
    rgb, _x, _y = STYLES[style]
    if style == HOUSE:
        return (HOUSE_SHARE * ao,) * 3
    if style == UNDER:
        return (UNDER_SHARE * ao,) * 3
    if base_rgb is not None:
        rgb = base_rgb
    if style == GLOW_STYLE:
        return tuple(rgb)
    return tuple(min(1.0, c * ao * (1.0 + wear)) for c in rgb)
