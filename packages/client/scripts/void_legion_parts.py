# The Void Legion's kit, piece by piece (bake-popup-marine-void-legion-
# model.py; the shell builders are in void_legion_kit.py). Sizes are
# fractions of the soldier's height H or of the base region each piece
# covers, so the kit fits the standard marine and the heavy armour alike.
import numpy as np
from mathutils import Vector

from void_legion_kit import (
    AETHER,
    GLOW,
    METAL,
    PANEL,
    VOID_BLACK,
    hull,
    inflated_hull,
    limb_seam,
    limb_shell,
    part_bvh,
    prism,
    ribbon,
)

HEAD_BONES = ("Head", "head_end", "headfront")
# The plain House colour COLOR_0 carries is set by bake_marine_surface.py
# for PANEL; this rgb is only kept for the record.
HOUSE = (0.95, 0.95, 0.95)


def bounds(points, lo=2, hi=98):
    return np.percentile(points, lo, axis=0), np.percentile(points, hi, axis=0)


def helmet(body):
    """Angular helmet enclosing the base head: a prow-fronted shell, a
    V-shaped visor slit following the prow, and a swept-back crest."""
    pts = body.co[body.region(*HEAD_BONES)]
    lo, hi = bounds(pts)
    cx = (lo[0] + hi[0]) / 2
    cy = (lo[1] + hi[1]) / 2
    w = (hi[0] - lo[0]) / 2 * 1.08
    f = (cy - lo[1]) * 1.06  # front (-y) reach
    b = (hi[1] - cy) * 1.02  # back reach
    z0, z1 = lo[2], hi[2]
    h = z1 - z0
    ring = lambda z, spec: [Vector((cx + sx * x, cy + y, z)) for x, y in spec for sx in ((1,) if x == 0 else (-1, 1))]
    shell = (
        ring(z0 + 0.10 * h, [(0, -f * 1.12), (w * 0.72, -f * 0.9), (w * 1.0, -f * 0.1), (w * 0.9, b * 0.86), (0, b * 1.0)])
        + ring(z0 + 0.42 * h, [(0, -f * 1.18), (w * 0.95, -f * 0.78), (w * 1.12, 0), (w * 1.0, b * 0.95)])
        + ring(z0 + 0.70 * h, [(0, -f * 1.06), (w * 0.98, -f * 0.75), (w * 1.08, b * 0.2), (w * 0.9, b * 0.95)])
        + ring(z1 + 0.05 * h, [(w * 0.5, -f * 0.3), (w * 0.58, b * 0.55), (0, -f * 0.62)])
        + ring(z0 - 0.04 * h, [(w * 0.85, b * 1.12), (0, b * 1.22)])
    )
    parts = [hull(shell, "Head", METAL, VOID_BLACK)]
    bvh = part_bvh(parts[0])
    # The visor: columns across the face, each a vertical pair of rays.
    columns = 9
    z_mid = z0 + 0.54 * h
    half = 0.05 * h
    rows = []
    for i in range(columns):
        x = cx + w * 0.86 * (2 * i / (columns - 1) - 1)
        origin_y = cy - 3 * f
        rows.append(((x, origin_y, z_mid + half), (x, origin_y, z_mid - half), (0, 1, 0)))
    visor = ribbon(bvh, rows, "Head", body.height)
    if visor:
        parts.append(visor)
    # The crest: a thin blade along the crown, swept back past the helmet.
    t = 0.07 * w
    top = z1 + 0.05 * h
    crest = [Vector((cx + s * t, cy + y, z)) for s in (-1, 1) for y, z in (
        (-f * 0.55, top - 0.02 * h), (b * 0.2, top + 0.2 * h), (b * 1.35, top + 0.12 * h), (b * 1.15, top - 0.25 * h)
    )]
    parts.append(hull(crest, "Head", PANEL, HOUSE))
    return parts


def shoulders(body):
    """Angular pauldrons in the House colour over the base shoulders, each
    with an aether rim along its lower edge and a swept-back fin."""
    H = body.height
    parts = []
    for side, bone in ((1, "LeftShoulder"), (-1, "RightShoulder")):
        sel = body.region(bone)
        xs = (body.co[:, 0] - body.cx) * side
        outer = sel & (xs > np.percentile(xs[sel], 45)) & (body.co[:, 2] > np.percentile(body.co[sel, 2], 35))
        lo, hi = bounds(body.co[outer], 0, 100)
        arm = body.head(bone.replace("Shoulder", "Arm"))
        x_in = arm[0] - side * 0.035 * H
        x_out = arm[0] + side * 0.07 * H
        y_lo = max(lo[1] - 0.012 * H, arm[1] - 0.085 * H)
        y_hi = min(hi[1] + 0.012 * H, arm[1] + 0.075 * H)
        z_top = hi[2] + 0.012 * H
        z_low = arm[2] - 0.04 * H
        x_mid = (x_in + x_out) / 2
        # Sloped like a real pauldron: high at the neck, falling to the arm.
        plate = [Vector(p) for p in (
            (x_in, y_lo + 0.01 * H, z_top), (x_in, y_hi - 0.01 * H, z_top),
            (x_mid, y_lo, z_top - 0.012 * H), (x_mid, y_hi, z_top - 0.012 * H),
            (x_out, y_lo + 0.012 * H, z_top - 0.05 * H), (x_out, y_hi - 0.012 * H, z_top - 0.05 * H),
            (x_out + side * 0.01 * H, y_lo + 0.025 * H, z_low), (x_out + side * 0.01 * H, y_hi - 0.025 * H, z_low),
            (x_mid, y_lo + 0.015 * H, z_low + 0.03 * H), (x_mid, y_hi - 0.015 * H, z_low + 0.03 * H),
        )]
        parts.append(hull(plate, bone, PANEL, HOUSE))
        # The rim light: a thin band just outside the plate's lower edge.
        rim_x = x_out + side * 0.012 * H
        rim = [Vector((rim_x + side * dx, y, z_low + dz)) for dx in (0, 0.004 * H) for dz in (0.004 * H, 0.014 * H)
               for y in (y_lo + 0.02 * H, y_hi - 0.02 * H)]
        parts.append(hull(rim, bone, GLOW, AETHER))
        th = 0.006 * H
        d = y_hi - y_lo
        x_fin = x_mid + 0.35 * (x_out - x_mid)
        fin = [Vector((x_fin + dx, y, z)) for dx in (-th, th) for y, z in (
            (y_lo + 0.3 * d, z_top - 0.03 * H),
            (y_hi - 0.05 * d, z_top - 0.035 * H),
            (y_hi + 0.4 * d, z_top + 0.075 * H),
            (y_hi + 0.15 * d, z_top + 0.06 * H),
        )]
        parts.append(hull(fin, bone, PANEL, HOUSE))
    return parts


def chest(body):
    """A faceted breastplate in the House colour over the base chest, an
    aether core in a black hexagonal frame at its centre."""
    H = body.height
    torso = body.region("LeftShoulder", "RightShoulder", "Spine", "Spine01", "Spine02", "neck")
    z = body.co[:, 2]
    band = torso & (z > 0.66 * H) & (z < 0.86 * H) & (np.abs(body.co[:, 0] - body.cx) < 0.075 * H)
    cy = np.median(body.co[band, 1])
    front = band & (body.co[:, 1] < cy)
    pts = body.co[front]
    centre = pts.mean(axis=0) + np.array([0, 0.04 * H, 0])
    parts = [inflated_hull(pts, "Spine", PANEL, HOUSE, 1.1, centre)]
    bvh = part_bvh(parts[0])
    hit, normal, _i, _d = bvh.ray_cast(Vector((body.cx, pts[:, 1].min() - H, 0.79 * H)), Vector((0, 1, 0)))
    if hit is not None:
        axis = -normal
        parts.append(prism(hit - axis * 0.004 * H, axis, 0.05 * H, 0.012 * H, 6, "Spine", METAL, VOID_BLACK, up=(0, 0, 1)))
        parts.append(prism(hit - axis * 0.012 * H, axis, 0.03 * H, 0.008 * H, 6, "Spine", GLOW, AETHER, up=(0, 0, 1)))
    return parts


def backpack(body):
    """A black faceted pack, an aether emitter ring on its back, two swept
    radiator vanes."""
    H = body.height
    z = body.co[:, 2]
    upper = (z > 0.62 * H) & (z < 0.92 * H) & (np.abs(body.co[:, 0] - body.cx) < 0.13 * H)
    y_back = np.percentile(body.co[upper, 1], 98)
    y_mid = np.median(body.co[upper, 1])
    sel = upper & (body.co[:, 1] > y_mid + 0.55 * (y_back - y_mid))
    names, counts = np.unique(body.bone[sel], return_counts=True)
    bone = "Spine" if "Spine" in names else str(names[counts.argmax()])
    pts = body.co[sel]
    lo, hi = bounds(pts, 0, 100)
    centre = pts.mean(axis=0)
    parts = [inflated_hull(pts, bone, METAL, VOID_BLACK, 1.1, centre - np.array([0, 0.02 * H, 0]))]
    back = hi[1] + 0.012 * H
    mid_z = (lo[2] + hi[2]) / 2
    r = 0.06 * H
    parts.append(prism((body.cx, back, mid_z), (0, 1, 0), r, 0.016 * H, 8, bone, METAL, VOID_BLACK))
    parts.append(prism((body.cx, back + 0.01 * H, mid_z), (0, 1, 0), r * 0.72, 0.008 * H, 8, bone, GLOW, AETHER))
    parts.append(prism((body.cx, back + 0.016 * H, mid_z), (0, 1, 0), r * 0.36, 0.006 * H, 8, bone, METAL, VOID_BLACK))
    width = hi[0] - lo[0]
    th = 0.006 * H
    for s in (-1, 1):
        x = body.cx + s * 0.32 * width
        vane = [Vector((x + dx, y, zz)) for dx in (-th, th) for y, zz in (
            (lo[1] + 0.3 * (hi[1] - lo[1]), hi[2] - 0.03 * H),
            (hi[1], hi[2] - 0.04 * H),
            (hi[1] + 0.07 * H, hi[2] + 0.06 * H),
            (hi[1] + 0.02 * H, hi[2] + 0.055 * H),
        )]
        parts.append(hull(vane, bone, METAL, VOID_BLACK))
        tip = [Vector((x + dx, y, zz)) for dx in (-th * 1.4, th * 1.4) for y, zz in (
            (hi[1] + 0.05 * H, hi[2] + 0.045 * H), (hi[1] + 0.072 * H, hi[2] + 0.062 * H), (hi[1] + 0.035 * H, hi[2] + 0.06 * H),
        )]
        parts.append(hull(tip, bone, GLOW, AETHER))
    return parts


def limbs(body):
    """Bracers, upper-arm plates and greaves in black with a light seam down
    each; thigh plates in the House colour."""
    parts = []
    for side, s in (("Left", 1), ("Right", -1)):
        specs = [
            (f"{side}ForeArm", f"{side}Hand", 0.28, 0.95, METAL, VOID_BLACK, 1.22, (s, 0, 0)),
            (f"{side}Arm", f"{side}ForeArm", 0.3, 0.85, METAL, VOID_BLACK, 1.12, (s, 0, 0)),
            (f"{side}Leg", f"{side}Foot", 0.18, 0.86, METAL, VOID_BLACK, 1.14, (0, -1, 0)),
        ]
        for bone, child, lo, hi, cls, rgb, inflate, outward in specs:
            shell = limb_shell(body, bone, child, lo, hi, cls, rgb, inflate)
            parts.append(shell)
            seam = ribbon(part_bvh(shell), limb_seam(body, bone, child, lo + 0.08, hi - 0.08, outward), bone, body.height)
            if seam:
                parts.append(seam)
        thigh = limb_shell(
            body, f"{side}UpLeg", f"{side}Leg", 0.22, 0.82, PANEL, HOUSE, 1.12,
            side_filter=lambda co: co[:, 1] < np.median(co[body.region(f"{side}UpLeg"), 1]),
        )
        parts.append(thigh)
    return parts


def rifle(body, titan):
    """The energy rifle, rigid on RightHand: an angular receiver over the
    fist, a long barrel ringed by three aether coils, a glowing power cell
    on each flank and a glowing muzzle. In the hand bone's frame, +y runs
    along the hand (where the base rifle pointed) and +z is the thumb side."""
    origin, rot = body.frame("RightHand")
    scale = body.height * (1.15 if titan else 1.0)
    to_world = lambda p: Vector(origin + rot @ (np.asarray(p, float) * scale))
    axis = rot[:, 1]
    up = rot[:, 2]
    receiver = [to_world(p) for p in (
        (-0.024, 0.0, -0.012), (0.024, 0.0, -0.012), (-0.02, 0.0, 0.05), (0.02, 0.0, 0.05),
        (-0.018, 0.15, 0.042), (0.018, 0.15, 0.042), (-0.022, 0.175, -0.006), (0.022, 0.175, -0.006),
        (0.0, 0.05, 0.066), (0.0, 0.125, 0.058), (-0.014, -0.03, 0.02), (0.014, -0.03, 0.02),
    )]
    parts = [hull(receiver, "RightHand", METAL, VOID_BLACK)]
    barrel_z = 0.022
    parts.append(prism(to_world((0, 0.235, barrel_z)), axis, 0.0095 * scale, 0.13 * scale, 6, "RightHand", METAL, VOID_BLACK, up=up))
    for y in (0.195, 0.228, 0.261):
        parts.append(prism(to_world((0, y, barrel_z)), axis, 0.017 * scale, 0.013 * scale, 6, "RightHand", GLOW, AETHER, up=up))
    parts.append(prism(to_world((0, 0.302, barrel_z)), axis, 0.013 * scale, 0.01 * scale, 6, "RightHand", GLOW, AETHER, up=up))
    for s in (-1, 1):
        cell = [to_world((s * x, y, z)) for x in (0.021, 0.028) for y, z in ((0.04, 0.004), (0.12, 0.004), (0.04, 0.032), (0.11, 0.032))]
        parts.append(hull(cell, "RightHand", GLOW, AETHER))
    return parts


def build_kit(body, titan):
    return helmet(body) + shoulders(body) + chest(body) + backpack(body) + limbs(body) + rifle(body, titan)
