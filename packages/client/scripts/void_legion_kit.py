# The hard-surface kit bake-popup-marine-void-legion-model.py builds onto an
# existing soldier (see that script's header): every piece is a small
# faceted shell, rigid on ONE bone, sized and placed from the base mesh's
# own rest-pose regions, so the same code fits the standard marine and the
# heavy armour.
#
# Coordinates are Blender world space in the rest pose: +z up, the soldier
# faces -y, about 0.052 tall. Each builder returns a Part: world-space
# vertices and faces, the bone it rides on, and per-vertex surface classes
# and colours (the classes of bake_marine_surface.py).
import bmesh
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

from bake_marine_surface import GLOW, GRAPHITE, METAL, PANEL  # noqa: F401

# sRGB. Near-black gunmetal for the void plate, and the aether cyan (#5fd8ff)
# of the lights: docs/lore/galactic-lore.md.
VOID_BLACK = (0.085, 0.09, 0.105)
AETHER = (0.373, 0.847, 1.0)
# How far a light strip sits off the surface it is laid on, as a fraction of
# the soldier's height, so it never z-fights with it.
LIFT = 0.0012


class Part:
    def __init__(self, bone, verts, faces, cls, rgb):
        self.bone = bone
        self.verts = [tuple(v) for v in verts]
        self.faces = faces
        self.classes = np.full(len(self.verts), cls)
        self.rgb = np.tile(np.array(rgb, np.float32), (len(self.verts), 1))


def hull(points, bone, cls, rgb):
    """The convex hull of `points`: a faceted low-poly shell."""
    bm = bmesh.new()
    for p in points:
        bm.verts.new(p)
    result = bmesh.ops.convex_hull(bm, input=list(bm.verts))
    stray = {v for v in result["geom_unused"] + result["geom_interior"] if isinstance(v, bmesh.types.BMVert)}
    bmesh.ops.delete(bm, geom=list(stray), context="VERTS")
    bm.verts.index_update()
    verts = [v.co.copy() for v in bm.verts]
    faces = [[v.index for v in f.verts] for f in bm.faces]
    bm.free()
    return Part(bone, verts, faces, cls, rgb)


def inflated_hull(points, bone, cls, rgb, inflate, centre=None):
    pts = np.asarray(points)
    c = pts.mean(axis=0) if centre is None else np.asarray(centre)
    return hull([Vector(c + (p - c) * inflate) for p in pts], bone, cls, rgb)


def prism(centre, axis, radius, length, sides, bone, cls, rgb, up=None):
    """A `sides`-sided prism along `axis` (hexagonal rings, coils, discs)."""
    axis = Vector(axis).normalized()
    up = Vector(up if up is not None else (0, 0, 1))
    side = axis.cross(up).normalized()
    up = side.cross(axis).normalized()
    pts = []
    for end in (-0.5, 0.5):
        for k in range(sides):
            a = 2 * np.pi * (k + 0.5) / sides
            pts.append(Vector(centre) + axis * (end * length) + (side * np.cos(a) + up * np.sin(a)) * radius)
    return hull(pts, bone, cls, rgb)


def ribbon(bvh, rows, bone, height, rgb=AETHER, cls=GLOW):
    """A strip laid on the surface in `bvh`. `rows` is a list of
    (origin_left, origin_right, direction) rays; each hit becomes one row of
    the strip, lifted off the surface. Rows that miss are skipped."""
    verts = []
    normals = []
    for left, right, direction in rows:
        row = []
        for origin in (left, right):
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
    # Face the strip outward (the game's material is single-sided).
    outward = sum(normals, Vector())
    a, b, c = verts[0], verts[2], verts[3]
    if (b - a).cross(c - a).dot(outward) < 0:
        faces = [list(reversed(f)) for f in faces]
    return Part(bone, verts, faces, cls, rgb)


def part_bvh(part):
    return BVHTree.FromPolygons([Vector(v) for v in part.verts], part.faces)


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
        polys = [p.vertices[:] for p in mesh.data.polygons]
        self.bvh = BVHTree.FromPolygons([Vector(c) for c in self.co], polys)

    def head(self, bone):
        return np.array((self.armature.matrix_world @ self.armature.data.bones[bone].head_local)[:])

    def frame(self, bone):
        m = self.armature.matrix_world @ self.armature.data.bones[bone].matrix_local
        return np.array(m.translation[:]), np.array(m.to_3x3().normalized())

    def region(self, *bones):
        return np.isin(self.bone, bones)

    def along(self, bone, child):
        """Each vertex's position along bone -> child (0 at the joint, 1 at the child)."""
        a, b = self.head(bone), self.head(child)
        return (self.co - a) @ (b - a) / np.dot(b - a, b - a)


def limb_shell(body, bone, child, lo, hi, cls, rgb, inflate, side_filter=None):
    """A rigid faceted shell over the middle of a limb segment: the hull of
    the segment's vertices between fractions `lo` and `hi` along it."""
    t = body.along(bone, child)
    sel = body.region(bone) & (t > lo) & (t < hi)
    if side_filter is not None:
        sel &= side_filter(body.co)
    pts = body.co[sel]
    axis_a, axis_b = body.head(bone), body.head(child)
    # Inflate away from the bone's own line, not the shell's centroid, so a
    # thin limb stays centred on it.
    d = axis_b - axis_a
    foot = axis_a + np.outer((pts - axis_a) @ d / d.dot(d), d)
    return hull([Vector(f + (p - f) * inflate) for p, f in zip(pts, foot)], bone, cls, rgb)


def limb_seam(body, bone, child, lo, hi, outward, rows=6):
    """A glowing seam down a limb segment's `outward` side."""
    a, b = body.head(bone), body.head(child)
    d = b - a
    out = np.asarray(outward, float)
    out = out - d * out.dot(d) / d.dot(d)
    out /= np.linalg.norm(out)
    perp = np.cross(d / np.linalg.norm(d), out)
    half = 0.0045 * body.height
    reach = 0.3 * body.height
    rays = []
    for i in range(rows):
        p = a + d * (lo + (hi - lo) * i / (rows - 1))
        rays.append((p + out * reach - perp * half, p + out * reach + perp * half, -out))
    return rays
