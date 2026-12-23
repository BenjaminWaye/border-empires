# The Void Legion's armour, piece by piece (bake-popup-marine-void-legion-
# model.py; the shell builders are in void_legion_kit.py). Sizes are
# fractions of the soldier's height H or of the base region each piece
# covers, so the kit fits the standard marine and the heavy armour alike.
#
# The design: matte black plate edged in polished trim, recessed panel
# lines, the House colour on the breastplate, the pauldrons, the crest and
# the thigh plates, and few, thin, symmetric aether lights -- the visor slit,
# the chest core, a rim under each pauldron, a seam down each greave, the
# backpack's emitter ring and the rifle's coils. One deliberate asymmetry:
# the left (shield-side) pauldron carries a swept fin, the right (rifle side)
# stays clear, and a comm unit sits on the right of the helmet.
import numpy as np
from mathutils import Vector

from void_legion_kit import (
    GLOW_STYLE,
    HOUSE,
    PLATE,
    RIGID,
    SOFT,
    STIFF,
    TRIM,
    annulus,
    casing,
    ring_points,
    part_bvh,
    prism,
    segment_plate,
    shell,
    strip,
)

HEAD_BONES = ("Head", "head_end", "headfront")


def bounds(points, lo=2, hi=98):
    return np.percentile(points, lo, axis=0), np.percentile(points, hi, axis=0)


def helmet(body):
    """A prow-fronted helmet over the base head: a faceplate with a thin V
    visor slit under an overhanging brow, a swept crest, a comm unit."""
    H = body.height
    lo, hi = bounds(body.co[body.region(*HEAD_BONES)])
    cx, cy = (lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2
    w = (hi[0] - lo[0]) / 2 * 1.08
    f, b = (cy - lo[1]) * 1.06, (hi[1] - cy) * 1.02
    z0, z1 = lo[2], hi[2]
    h = z1 - z0

    def ring(z, spec):
        return [(cx + sx * x, cy + y, z) for x, y in spec for sx in ((1,) if x == 0 else (-1, 1))]

    dome = (
        ring(z0 + 0.06 * h, [(0, -f * 1.02), (w * 0.8, -f * 0.78), (w * 1.0, -f * 0.1), (w * 0.92, b * 0.86), (0, b * 1.0)])
        + ring(z0 + 0.45 * h, [(w * 1.08, -f * 0.55), (w * 1.12, 0), (w * 1.02, b * 0.95)])
        + ring(z0 + 0.72 * h, [(0, -f * 1.0), (w * 0.98, -f * 0.7), (w * 1.06, b * 0.2), (w * 0.9, b * 0.95)])
        + ring(z1 + 0.06 * h, [(w * 0.52, -f * 0.25), (w * 0.6, b * 0.55), (0, -f * 0.55)])
        + ring(z0 - 0.06 * h, [(w * 0.86, b * 1.14), (0, b * 1.24)])
    )
    parts = [shell(dome, "Head", PLATE, H, RIGID, bevel=0.005, inset=0.008, inset_min_area=0.006)]
    face = ring(z0 + 0.2 * h, [(0, -f * 1.2), (w * 0.62, -f * 0.98), (w * 0.86, -f * 0.55)]) + ring(
        z0 + 0.66 * h, [(0, -f * 1.26), (w * 0.82, -f * 0.98), (w * 0.95, -f * 0.5)]) + ring(
        z0 + 0.02 * h, [(0, -f * 1.05), (w * 0.4, -f * 0.88)])
    faceplate = shell(face, "Head", PLATE, H, RIGID, bevel=0.004)
    parts.append(faceplate)
    brow = ring(z0 + 0.62 * h, [(0, -f * 1.3), (w * 0.96, -f * 1.02), (w * 1.02, -f * 0.6)]) + ring(
        z0 + 0.8 * h, [(0, -f * 1.2), (w * 0.95, -f * 0.95), (w * 0.98, -f * 0.5)])
    parts.append(shell(brow, "Head", PLATE, H, RIGID, bevel=0.004))
    bvh = part_bvh(faceplate)
    z_eye, half = z0 + 0.47 * h, 0.032 * h
    rays = []
    for i in range(11):
        x = cx + w * 0.72 * (2 * i / 10 - 1)
        rays.append(((x, cy - 4 * f, z_eye + half), (x, cy - 4 * f, z_eye - half), (0, 1, 0)))
    visor = strip(bvh, rays, "Head", H, RIGID)
    if visor:
        parts.append(visor)
    t = 0.06 * w
    top = z1 + 0.06 * h
    crest = [(cx + s * t * k, cy + y, z) for s in (-1, 1) for k, y, z in (
        (1.0, -f * 0.5, top - 0.03 * h), (1.0, b * 0.1, top + 0.18 * h), (0.7, b * 1.4, top + 0.1 * h), (0.7, b * 1.2, top - 0.22 * h)
    )]
    parts.append(shell(crest, "Head", HOUSE, H, RIGID, bevel=0.003))
    comm = Vector((cx - w * 1.16, cy + b * 0.1, z0 + 0.45 * h))
    parts.append(prism(comm, (1, 0, 0), (0, 1, 0), 0.07 * H, 0.035 * H, 6, "Head", PLATE, H, RIGID, bevel=0.004))
    parts.append(prism(comm + Vector((0, 0.01 * H, 0.1 * H)), (0, 0, 1), (1, 0, 0), 0.006 * H, 0.16 * H, 4, "Head", TRIM, H, RIGID, taper=0.5, bevel=0))
    return parts


def shoulders(body):
    """Sloped House-colour pauldrons with a recessed top panel and an aether
    rim under the lower edge; a swept fin on the left one only."""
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
        z_low = arm[2] - 0.045 * H
        x_mid = (x_in + x_out) / 2
        plate = [(x_in, y_lo + 0.01 * H, z_top), (x_in, y_hi - 0.01 * H, z_top),
                 (x_mid, y_lo, z_top - 0.012 * H), (x_mid, y_hi, z_top - 0.012 * H),
                 (x_out, y_lo + 0.012 * H, z_top - 0.05 * H), (x_out, y_hi - 0.012 * H, z_top - 0.05 * H),
                 (x_out + side * 0.012 * H, y_lo + 0.025 * H, z_low), (x_out + side * 0.012 * H, y_hi - 0.025 * H, z_low),
                 (x_mid, y_lo + 0.015 * H, z_low + 0.03 * H), (x_mid, y_hi - 0.015 * H, z_low + 0.03 * H)]
        parts.append(shell(plate, bone, HOUSE, H, STIFF, bevel=0.006, inset=0.012, inset_min_area=0.006))
        # The rim light: a thin even band just under the plate's lower edge.
        rx = x_out + side * 0.014 * H
        rim = [(rx + side * dx, y, z_low + dz) for dx in (0.0, 0.003 * H) for dz in (0.006 * H, 0.011 * H)
               for y in (y_lo + 0.028 * H, y_hi - 0.028 * H)]
        parts.append(shell(rim, bone, GLOW_STYLE, H, STIFF, bevel=0))
        if side > 0:
            th = 0.005 * H
            d = y_hi - y_lo
            xf = x_mid + 0.3 * (x_out - x_mid)
            fin = [(xf + dx, y, z) for dx in (-th, th) for y, z in (
                (y_lo + 0.3 * d, z_top - 0.03 * H), (y_hi - 0.05 * d, z_top - 0.035 * H),
                (y_hi + 0.45 * d, z_top + 0.075 * H), (y_hi + 0.2 * d, z_top + 0.055 * H))]
            parts.append(shell(fin, bone, HOUSE, H, STIFF, bevel=0.002))
    return parts


def torso(body):
    """House-colour breastplate with a recessed centre panel and a small
    aether core; a black abdomen plate and belt below it."""
    H = body.height
    z, x, y = body.co[:, 2], body.co[:, 0], body.co[:, 1]
    trunk = body.region("LeftShoulder", "RightShoulder", "Spine", "Spine01", "Spine02", "neck", "Hips")
    band = trunk & (z > 0.68 * H) & (z < 0.86 * H) & (np.abs(x - body.cx) < 0.075 * H)
    cy = np.median(y[band])
    pts = body.co[band & (y < cy)]
    centre = pts.mean(axis=0) + np.array([0, 0.04 * H, 0])
    chest = casing(centre + (pts - centre) * 1.06, "Spine02", HOUSE, H, 1.0, STIFF, chamfer=1.0, inset=0.012, inset_min_area=0.01)
    parts = [chest]
    hit, normal, _i, _d = part_bvh(chest).ray_cast(Vector((body.cx, pts[:, 1].min() - H, 0.79 * H)), Vector((0, 1, 0)))
    if hit is not None:
        n = Vector(normal)
        parts.append(prism(hit + n * 0.004 * H, n, (1, 0, 0), 0.036 * H, 0.012 * H, 6, "Spine02", PLATE, H, STIFF, bevel=0.003))
        parts.append(prism(hit + n * 0.011 * H, n, (1, 0, 0), 0.02 * H, 0.004 * H, 6, "Spine02", GLOW_STYLE, H, STIFF, bevel=0))
    # Two layered abdominal plates, the upper overlapping the lower.
    for z_lo, z_hi, bone in ((0.63, 0.69, "Spine01"), (0.585, 0.64, "Spine")):
        ab = trunk & (z > z_lo * H) & (z < z_hi * H) & (np.abs(x - body.cx) < 0.055 * H) & (y < cy)
        if ab.sum() >= 6:
            p = body.co[ab]
            c = p.mean(axis=0) + np.array([0, 0.02 * H, 0])
            parts.append(casing(c + (p - c) * 1.12, bone, PLATE, H, 1.0, STIFF, chamfer=0.9))
    # A slim octagonal belt fitted to the waist, a buckle plate in front.
    waist = body.region("Hips", "Spine") & (z > 0.55 * H) & (z < 0.6 * H) & (np.abs(x - body.cx) < 0.13 * H)
    if waist.sum() >= 8:
        w = body.co[waist]
        wc = np.array([body.cx, np.median(w[:, 1]), 0.0])
        rx = np.percentile(np.abs(w[:, 0] - wc[0]), 97) * 1.08
        # No deeper than it is wide: the heavy armour's back skirt is not waist.
        ry = min(np.percentile(np.abs(w[:, 1] - wc[1]), 97) * 1.12, rx * 0.8)
        pts = []
        for zz in (0.553 * H, 0.597 * H):
            pts += ring_points(Vector((wc[0], wc[1], zz)), Vector((0, 0, 1)), Vector((1, 0, 0)), (rx, ry), 8)
        parts.append(shell(pts, "Hips", PLATE, H, STIFF, bevel=0.004))
        bx, by = wc[0], wc[1] - ry * 0.97
        buckle = [(bx + sx * 0.028 * H, by + dy, 0.575 * H + sz * 0.022 * H) for sx in (-1, 1) for sz in (-1, 1) for dy in (0, -0.01 * H)]
        parts.append(shell(buckle, "Hips", PLATE, H, STIFF, bevel=0.004))
    return parts


def backpack(body):
    """A compact black pack (chamfered, a recessed back panel), an aether
    emitter ring and two short House-colour radiator vanes."""
    H = body.height
    z = body.co[:, 2]
    upper = (z > 0.66 * H) & (z < 0.88 * H) & (np.abs(body.co[:, 0] - body.cx) < 0.1 * H)
    y_back = np.percentile(body.co[upper, 1], 95)
    top, bottom = 0.87 * H, 0.7 * H
    hw, depth = 0.066 * H, 0.045 * H
    y0, y1 = y_back - 0.01 * H, y_back + depth
    pts = [(body.cx + sx * w, y, zz) for sx in (-1, 1) for w, y, zz in (
        (hw, y0, top), (hw, y0, bottom), (hw * 0.85, y1, top - 0.02 * H), (hw * 0.85, y1, bottom + 0.03 * H))]
    parts = [shell(pts, "Spine", PLATE, H, STIFF, bevel=0.008, inset=0.014, inset_min_area=0.01)]
    mid_z = (top + bottom) / 2 + 0.01 * H
    back = y1
    parts.append(prism((body.cx, back + 0.004 * H, mid_z), (0, 1, 0), (1, 0, 0), 0.04 * H, 0.01 * H, 8, "Spine", PLATE, H, STIFF, bevel=0.003))
    parts.append(annulus(Vector((body.cx, back + 0.0095 * H, mid_z)), (0, 1, 0), (1, 0, 0), 0.026 * H, 0.033 * H, 16, "Spine", H, stiffness=STIFF))
    parts.append(prism((body.cx, back + 0.009 * H, mid_z), (0, 1, 0), (1, 0, 0), 0.018 * H, 0.004 * H, 8, "Spine", TRIM, H, STIFF, bevel=0))
    th = 0.005 * H
    for s in (-1, 1):
        x = body.cx + s * 0.045 * H
        vane = [(x + dx, y, zz) for dx in (-th, th) for y, zz in (
            (y0 + 0.01 * H, top - 0.01 * H), (y1 - 0.005 * H, top - 0.02 * H),
            (y1 + 0.025 * H, top + 0.04 * H), (y1 - 0.005 * H, top + 0.045 * H))]
        parts.append(shell(vane, "Spine", HOUSE, H, STIFF, bevel=0.002))
    return parts


def limbs(body):
    """Upper-arm plates, House-colour bracers, armoured gauntlets, House-colour thigh
    plates, knee caps, greaves with one seam each, armoured boots."""
    H = body.height
    parts = []
    for side, s in (("Left", 1), ("Right", -1)):
        parts.append(segment_plate(body, f"{side}Arm", f"{side}ForeArm", 0.32, 0.82, PLATE, sides=6, pad=1.12, bevel=0.005))
        # House-colour bracers: the aiming forearms face the battle camera.
        parts.append(segment_plate(body, f"{side}ForeArm", f"{side}Hand", 0.3, 0.95, HOUSE, sides=8, pad=1.2,
                                   bevel=0.005, inset=0.008, inset_min_area=0.004))
        hand = body.co[body.region(f"{side}Hand")]
        if len(hand) >= 8:
            c = hand.mean(axis=0)
            parts.append(casing(hand, f"{side}Hand", PLATE, H, 1.05, STIFF, chamfer=1.0))
        # Thighs swing furthest: a roomier plate on softer weights.
        parts.append(segment_plate(body, f"{side}UpLeg", f"{side}Leg", 0.2, 0.78, HOUSE, sides=8, pad=1.2, stiffness=SOFT,
                                   bevel=0.006, inset=0.01, inset_min_area=0.008))
        greave = segment_plate(body, f"{side}Leg", f"{side}Foot", 0.14, 0.86, PLATE, sides=8, pad=1.14,
                               bevel=0.005, inset=0.008, inset_min_area=0.006)
        parts.append(greave)
        knee = body.head(f"{side}Leg")
        kp = [(knee[0] + dx, knee[1] - 0.05 * H + dy, knee[2] + dz) for dx, dy, dz in (
            (-0.035 * H, 0.0, 0.03 * H), (0.035 * H, 0.0, 0.03 * H), (-0.04 * H, 0.0, -0.04 * H), (0.04 * H, 0.0, -0.04 * H),
            (0.0, -0.022 * H, 0.0), (-0.03 * H, 0.03 * H, 0.0), (0.03 * H, 0.03 * H, 0.0))]
        parts.append(shell(kp, f"{side}Leg", PLATE, H, STIFF, bevel=0.004))
        a, b = body.head(f"{side}Leg"), body.head(f"{side}Foot")
        rays = []
        for i in range(7):
            p = a + (b - a) * (0.24 + 0.52 * i / 6)
            rays.append(((p[0] - 0.006 * H, p[1] - H, p[2]), (p[0] + 0.006 * H, p[1] - H, p[2]), (0, 1, 0)))
        seam = strip(part_bvh(greave), rays, f"{side}Leg", H)
        if seam:
            parts.append(seam)
        foot = body.co[body.region(f"{side}Foot", f"{side}ToeBase")]
        if len(foot) >= 8:
            c = foot.mean(axis=0)
            parts.append(casing(foot, f"{side}Foot", PLATE, H, 1.06, STIFF, chamfer=0.8, inset=0.008, inset_min_area=0.01))
    return parts
