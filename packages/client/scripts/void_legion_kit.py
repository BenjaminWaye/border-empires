# The hard-surface toolkit bake-popup-marine-void-legion-model.py builds the
# Void Legion's armour with (the pieces themselves are in
# void_legion_parts.py; skinning, culling and the surface bake in
# void_legion_finish.py).
#
# Coordinates are Blender world space in the rest pose: +z up, the soldier
# faces -y, H (about 0.052) tall. Every piece is a Part: a small polygon
# mesh with a STYLE per face, the bone it is anchored to, how stiffly it
# follows the body (see void_legion_finish.skin_weights) and, for a closed
# convex shell, the planes the hidden-body cull tests against.
#
# The design language, applied by `finish_shell` to every closed shell:
# near-coplanar facets merged into clean planes, every hard edge chamfered
# (the chamfer is polished "trim" metal, so it catches the light), and the
# biggest flat faces inset as recessed panels whose walls read as dark panel
# lines.
import math

import bmesh
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

# Face styles. The colours (sRGB) and how they map to the marine shader's
# surface classes are in void_legion_finish.STYLES.
PLATE, TRIM, RECESS, HOUSE, GLOW_STYLE, UNDER = range(6)
# How a piece follows the body: RIGID on its anchor bone (helmet, rifle), or
# skinned like the body under it, the weights smoothed over this radius (a
# fraction of H) so a plate bends as one piece instead of creasing.
RIGID = 0.0
STIFF = 0.16
SOFT = 0.08
# A light strip sits this far (fraction of H) off the surface it is laid on.
LIFT = 0.0015


class Part:
    def __init__(self, bone, verts, faces, styles, stiffness=STIFF, planes=None):
        self.bone = bone
        self.verts = [Vector(v) for v in verts]
        self.faces = [list(f) for f in faces]
        self.styles = list(styles)
        self.stiffness = stiffness
        self.planes = planes  # (normals, offsets) of a closed convex shell, else None


def _bm_from(verts, faces=None):
    bm = bmesh.new()
    made = [bm.verts.new(v) for v in verts]
    for f in faces or []:
        try:
            bm.faces.new([made[i] for i in f])
        except ValueError:
            pass
    bm.verts.index_update()
    return bm


def _style_layer(bm):
    return bm.faces.layers.int.get("style") or bm.faces.layers.int.new("style")


def _planes(bm):
    normals = np.array([f.normal[:] for f in bm.faces])
    offsets = np.array([f.normal.dot(f.verts[0].co) for f in bm.faces])
    return normals, offsets


def _part(bm, bone, stiffness, planes=None):
    layer = _style_layer(bm)
    bm.verts.index_update()
    verts = [v.co.copy() for v in bm.verts]
    faces = [[v.index for v in f.verts] for f in bm.faces]
    styles = [f[layer] for f in bm.faces]
    bm.free()
    return Part(bone, verts, faces, styles, stiffness, planes)


def finish_shell(bm, style, height, bevel=0.006, inset=0.0, inset_min_area=0.0, flat=4.0, sharp=24.0):
    """Clean planes, chamfered edges, recessed panels; all faces `style`
    except the chamfers (TRIM) and the panel walls (RECESS). Returns the
    pre-chamfer planes for the hidden-body cull."""
    layer = _style_layer(bm)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bmesh.ops.dissolve_limit(bm, angle_limit=math.radians(flat), verts=bm.verts, edges=bm.edges)
    for f in bm.faces:
        f[layer] = style
    bm.normal_update()
    planes = _planes(bm)
    edges = [e for e in bm.edges if e.is_manifold and e.calc_face_angle(0.0) > math.radians(sharp)]
    if bevel > 0 and edges:
        result = bmesh.ops.bevel(bm, geom=edges, offset=bevel * height, offset_type="OFFSET", segments=1,
                                 profile=0.5, affect="EDGES", clamp_overlap=True)
        for f in result["faces"]:
            f[layer] = TRIM
    if inset > 0:
        big = [f for f in bm.faces if f[layer] == style and f.calc_area() > inset_min_area * height * height]
        if big:
            result = bmesh.ops.inset_individual(bm, faces=big, thickness=inset * height, depth=-0.004 * height,
                                                use_even_offset=True)
            for f in result["faces"]:
                f[layer] = RECESS
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return planes


# Cube faces and edges: an 18-sided casing is a box with every edge chamfered.
_KDOP = np.array([(x, y, z) for x in (-1, 0, 1) for y in (-1, 0, 1) for z in (-1, 0, 1)
                  if 1 <= abs(x) + abs(y) + abs(z) <= 2], float)


def kdop(points, pad=1.0, chamfer=1.0):
    """The corners of the 18-sided discrete-orientation polytope bounding a
    dense point cloud, scaled about its centre by `pad`: a box with every
    edge chamfered. `chamfer` 1 cuts the edges as tight as the cloud
    allows, 0 leaves a plain box; between, a narrower band."""
    pts = np.asarray(points, float)
    c = (pts.min(axis=0) + pts.max(axis=0)) / 2
    n = _KDOP / np.linalg.norm(_KDOP, axis=1, keepdims=True)
    d = ((pts - c) @ n.T).max(axis=0) * pad
    axes = {tuple(_KDOP[i]): d[i] for i in range(len(n)) if np.abs(_KDOP[i]).sum() == 1}
    for i, v in enumerate(_KDOP):
        if np.abs(v).sum() == 2:
            parts = [np.eye(3)[a] * v[a] for a in range(3) if v[a] != 0]
            corner = sum(axes[tuple(p)] for p in parts) / math.sqrt(2)
            d[i] = corner - chamfer * (corner - d[i])
    corners = []
    count = len(n)
    for i in range(count):
        for j in range(i + 1, count):
            for k in range(j + 1, count):
                m = n[[i, j, k]]
                if abs(np.linalg.det(m)) < 1e-6:
                    continue
                p = np.linalg.solve(m, d[[i, j, k]])
                if np.all(n @ p <= d + 1e-9 * (1 + abs(d).max())):
                    corners.append(p)
    return c + np.unique(np.round(np.array(corners), 12), axis=0)


def shell(points, bone, style, height, stiffness=STIFF, **detail):
    """A finished convex shell over `points`."""
    bm = _bm_from([Vector(p) for p in points])
    result = bmesh.ops.convex_hull(bm, input=list(bm.verts))
    stray = {v for v in result["geom_unused"] + result["geom_interior"] if isinstance(v, bmesh.types.BMVert)}
    bmesh.ops.delete(bm, geom=list(stray), context="VERTS")
    planes = finish_shell(bm, style, height, **detail)
    return _part(bm, bone, stiffness, planes)


def casing(points, bone, style, height, pad=1.1, stiffness=STIFF, chamfer=0.35, inset=0.0, inset_min_area=0.0, trim_area=0.0012):
    """A chamfered box casing over a dense point cloud: its chamfer facets
    are polished TRIM where narrow (a broad facet stays `style`, or it
    flares), its main faces `style`, optionally recessed panels.
    `chamfer` scales the chamfers (0 none, 1 the tight fit)."""
    corners = kdop(points, pad, chamfer)
    bm = _bm_from([Vector(p) for p in corners])
    result = bmesh.ops.convex_hull(bm, input=list(bm.verts))
    stray = {v for v in result["geom_unused"] + result["geom_interior"] if isinstance(v, bmesh.types.BMVert)}
    bmesh.ops.delete(bm, geom=list(stray), context="VERTS")
    layer = _style_layer(bm)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bmesh.ops.dissolve_limit(bm, angle_limit=math.radians(2), verts=bm.verts, edges=bm.edges)
    bm.normal_update()
    planes = _planes(bm)
    for f in bm.faces:
        narrow = f.calc_area() < trim_area * height * height
        f[layer] = style if max(abs(x) for x in f.normal) > 0.97 or not narrow else TRIM
    if inset > 0:
        big = [f for f in bm.faces if f[layer] == style and f.calc_area() > inset_min_area * height * height]
        if big:
            result = bmesh.ops.inset_individual(bm, faces=big, thickness=inset * height, depth=-0.004 * height,
                                                use_even_offset=True)
            for f in result["faces"]:
                f[layer] = RECESS
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return _part(bm, bone, stiffness, planes)


def ring_points(centre, axis, side, radii, sides, phase=0.5):
    """`sides` points round `centre` in the plane normal to `axis`;
    `radii` = (along `side`, along the third axis)."""
    axis = Vector(axis).normalized()
    side = (Vector(side) - axis * Vector(side).dot(axis)).normalized()
    up = axis.cross(side).normalized()
    return [Vector(centre) + side * (radii[0] * math.cos(a)) + up * (radii[1] * math.sin(a))
            for a in (2 * math.pi * (k + phase) / sides for k in range(sides))]


def prism(centre, axis, side, radius, length, sides, bone, style, height, stiffness=RIGID, taper=1.0, **detail):
    axis = Vector(axis).normalized()
    pts = ring_points(Vector(centre) - axis * (length / 2), axis, side, (radius, radius), sides)
    pts += ring_points(Vector(centre) + axis * (length / 2), axis, side, (radius * taper, radius * taper), sides)
    return shell(pts, bone, style, height, stiffness, **detail)


def annulus(centre, axis, side, inner, outer, sides, bone, height, style=GLOW_STYLE, stiffness=RIGID):
    """A flat ring of quads facing along `axis` (lights such as the emitter)."""
    a = ring_points(centre, axis, side, (outer, outer), sides)
    b = ring_points(centre, axis, side, (inner, inner), sides)
    verts = a + b
    faces = [[k, (k + 1) % sides, sides + (k + 1) % sides, sides + k] for k in range(sides)]
    part = Part(bone, verts, faces, [style] * sides, stiffness)
    return _face_along(part, Vector(axis))


def _face_along(part, outward):
    a, b, c = (part.verts[i] for i in part.faces[0][:3])
    if (b - a).cross(c - a).dot(outward) < 0:
        part.faces = [list(reversed(f)) for f in part.faces]
    return part


def strip(bvh, rays, bone, height, stiffness=STIFF, style=GLOW_STYLE):
    """A thin light laid on a surface. `rays`: (origin_a, origin_b, direction)
    per row; each pair of hits is one row of the strip."""
    verts, normals = [], []
    for a, b, direction in rays:
        row = []
        for origin in (a, b):
            hit, normal, _i, _d = bvh.ray_cast(Vector(origin), Vector(direction))
            if hit is None:
                break
            row.append(hit + normal * LIFT * height)
            normals.append(normal)
        if len(row) == 2:
            verts.extend(row)
    n = len(verts) // 2
    if n < 2:
        return None
    faces = [[2 * i, 2 * i + 2, 2 * i + 3, 2 * i + 1] for i in range(n - 1)]
    return _face_along(Part(bone, verts, faces, [style] * len(faces), stiffness), sum(normals, Vector()))


def part_bvh(part):
    return BVHTree.FromPolygons(part.verts, part.faces)


class Body:
    """The base mesh's rest-pose vertices, each with its dominant bone."""

    def __init__(self, mesh, armature):
        self.co = np.array([(mesh.matrix_world @ v.co)[:] for v in mesh.data.vertices])
        names = {g.index: g.name for g in mesh.vertex_groups}
        self.bone = np.array([
            names[max(v.groups, key=lambda g: g.weight).group] if v.groups else "" for v in mesh.data.vertices
        ], dtype=object)
        self.height = self.co[:, 2].max() - self.co[:, 2].min()
        self.cx = (self.co[:, 0].min() + self.co[:, 0].max()) / 2
        self.armature = armature

    def head(self, bone):
        return np.array((self.armature.matrix_world @ self.armature.data.bones[bone].head_local)[:])

    def frame(self, bone):
        m = self.armature.matrix_world @ self.armature.data.bones[bone].matrix_local
        return np.array(m.translation[:]), np.array(m.to_3x3().normalized())

    def region(self, *bones):
        return np.isin(self.bone, bones)

    def along(self, bone, child):
        a, b = self.head(bone), self.head(child)
        return (self.co - a) @ (b - a) / np.dot(b - a, b - a)


def segment_plate(body, bone, child, lo, hi, style, sides=8, pad=1.12, flatten=(1.0, 1.0), stiffness=STIFF, **detail):
    """A designed plate round a limb segment: a tapered octagonal sleeve
    fitted to the body between fractions `lo` and `hi` along the bone."""
    H = body.height
    a, b = body.head(bone), body.head(child)
    d = b - a
    axis = d / np.linalg.norm(d)
    side = np.cross(axis, (0, 1, 0)) if abs(axis[1]) < 0.9 else np.cross(axis, (1, 0, 0))
    side /= np.linalg.norm(side)
    third = np.cross(axis, side)
    t = body.along(bone, child)
    sel = body.region(bone) & (t > lo - 0.05) & (t < hi + 0.05)
    rel = body.co[sel] - a
    pts = []
    for frac in (lo, hi):
        near = np.abs(t[sel] - frac) < 0.12
        r = rel[near] if near.sum() >= 4 else rel
        c = a + d * frac
        ex = max(np.abs(r @ side).max(), 0.02 * H) * pad * flatten[0]
        ey = max(np.abs(r @ third).max(), 0.02 * H) * pad * flatten[1]
        centre_off = side * np.median(r @ side) * 0.5 + third * np.median(r @ third) * 0.5
        pts += ring_points(Vector(c + centre_off), Vector(axis), Vector(side), (ex, ey), sides)
    return shell(pts, bone, style, H, stiffness, **detail)
