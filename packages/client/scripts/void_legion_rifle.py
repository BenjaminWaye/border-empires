# The Void Legion's energy rifle (bake-popup-marine-void-legion-model.py),
# rigid on RightHand. Designed, not stacked: a chamfered receiver sloping to
# a hexagonal barrel shroud ringed by three thin aether coils, a recessed
# side panel with one thin light line per flank, a top rail and sight, a
# power cell under the receiver, and an angled foregrip that reaches the
# left palm where the clips hold it.
#
# Coordinates in the hand's frame, in units of the soldier's height H:
# x to the side, y along the hand (where the base rifle pointed), z up
# (world up in the aiming stance, so the rifle is never upside down on a rig
# whose hand bone rolls differently).
import numpy as np
from mathutils import Vector

from void_legion_kit import GLOW_STYLE, PLATE, RIGID, TRIM, prism, shell

BONE = "RightHand"


def rifle(body, titan, palm, up):
    """`palm`: the left palm in the hand bone's own frame (units of H)
    during the aiming stances; `up`: world up in that frame then."""
    H = body.height
    origin, rot = body.frame(BONE)
    scale = H * (1.15 if titan else 1.0)
    fwd = np.array([0.0, 1.0, 0.0])
    up = np.asarray(up, float) - fwd * np.dot(up, fwd)
    up /= np.linalg.norm(up)
    side = np.cross(fwd, up)
    basis = np.stack([side, fwd, up], axis=1)

    def at(x, y, z):
        return Vector(origin + rot @ (basis @ (np.array([x, y, z]) * scale)))

    def axis(v):
        return Vector(rot @ (basis @ np.asarray(v, float)))

    parts = []
    receiver = [at(sx * x, y, z) for sx in (-1, 1) for x, y, z in (
        (0.021, -0.015, -0.012), (0.018, -0.02, 0.04), (0.019, 0.17, -0.004), (0.016, 0.15, 0.04),
        (0.012, 0.0, 0.052), (0.012, 0.13, 0.05), (0.022, 0.06, -0.016))]
    parts.append(shell(receiver, BONE, PLATE, H, RIGID, bevel=0.004, inset=0.004, inset_min_area=0.002))
    rail = [at(sx * 0.007, y, z) for sx in (-1, 1) for y, z in ((0.01, 0.05), (0.13, 0.048), (0.012, 0.06), (0.125, 0.058))]
    parts.append(shell(rail, BONE, TRIM, H, RIGID, bevel=0))
    sight = [at(sx * 0.008, y, z) for sx in (-1, 1) for y, z in ((0.04, 0.058), (0.08, 0.058), (0.045, 0.074), (0.07, 0.074))]
    parts.append(shell(sight, BONE, PLATE, H, RIGID, bevel=0.002))
    barrel_z = 0.024
    parts.append(prism(at(0, 0.225, barrel_z), axis((0, 1, 0)), axis((1, 0, 0)), 0.017 * scale, 0.115 * scale, 6, BONE, PLATE, H, RIGID, bevel=0.003))
    for y in (0.19, 0.218, 0.246):
        parts.append(prism(at(0, y, barrel_z), axis((0, 1, 0)), axis((1, 0, 0)), 0.02 * scale, 0.005 * scale, 6, BONE, GLOW_STYLE, H, RIGID, bevel=0))
    parts.append(prism(at(0, 0.292, barrel_z), axis((0, 1, 0)), axis((1, 0, 0)), 0.012 * scale, 0.02 * scale, 6, BONE, TRIM, H, RIGID, taper=0.75, bevel=0.002))
    parts.append(prism(at(0, 0.303, barrel_z), axis((0, 1, 0)), axis((1, 0, 0)), 0.007 * scale, 0.003 * scale, 6, BONE, GLOW_STYLE, H, RIGID, bevel=0))
    for sx in (-1, 1):
        line = [at(sx * x, y, z) for x in (0.0205, 0.0225) for y, z in ((0.03, 0.014), (0.13, 0.016), (0.03, 0.018), (0.13, 0.02))]
        parts.append(shell(line, BONE, GLOW_STYLE, H, RIGID, bevel=0))
    cell = [at(sx * 0.014, y, z) for sx in (-1, 1) for y, z in ((0.02, -0.012), (0.075, -0.012), (0.025, -0.045), (0.07, -0.045))]
    parts.append(shell(cell, BONE, PLATE, H, RIGID, bevel=0.003))
    # The foregrip: from under the receiver's front to the left palm, so the
    # supporting gauntlet closes on it.
    px, py, pz = basis.T @ np.asarray(palm, float) * (H / scale)
    top = (0.0, min(max(py, 0.09), 0.15), -0.008)
    grip = []
    for (cx, cy, cz) in (top, (px * 0.85, py, pz - 0.004)):
        grip += [at(cx + dx, cy + dy, cz) for dx in (-0.008, 0.008) for dy in (-0.01, 0.01)]
    parts.append(shell(grip, BONE, PLATE, H, RIGID, bevel=0.002))
    return parts
