# Repaints the Meshy war banner's emblem (a planet-and-cog, which the lore
# gives to the Houses) as the Insurgents' raised fist (owner decision
# 2026-12-07; docs/lore/galactic-lore.md). Used by
# bake-planetary-defense-camp-models.py on the banner's base-colour image.
#
# The fist is the map's own mark: FIST_SILHOUETTE_PATH and FIST_CUTS_PATH in
# src/client-insurgent-insignia.ts (100-unit box, y down), copied below.
#
# Per emblem: the cream pixels are first painted over with the cloth colour,
# then the fist is stamped in the emblem's cream. Each pixel keeps its own
# brightness relative to its old colour, so the dirt and folds Meshy painted
# survive the change of shape.
import numpy as np

FIST_SILHOUETTE_PATH = (
    "M-28 -20Q-29 -40 -19 -40Q-13 -41 -11 -36Q-9 -44 1 -43Q8 -42 9 -36Q12 -42 19 -40Q25 -38 25 -31"
    "Q31 -33 32 -25Q33 -6 25 8L18 16L21 50L-19 50L-16 16Q-31 8 -32 -6Q-33 -16 -28 -20Z"
)
FIST_CUTS_PATH = "M-11 -35L-10 -20M9 -35L8 -20M25 -30L24 -18M-29 -14Q-12 -22 6 -16Q11 -14 9 -9M-27 -2Q-10 -4 9 -9M-14 17Q2 20 17 17"
CUT_WIDTH = 3.2  # paintInsurgentMark's minimum line width, in path units

# The two emblems (front and back of the cloth) on the 2048 px source
# texture, top-down pixels: (centre x, centre y, radius, quarter turns).
# Measured from meshy_output/.../town-kit/banner_base_color.png. The cloth is
# laid out on its side in the texture (the old round emblem hid this): a
# quarter turn anticlockwise (np.rot90) stands the fist upright on the cloth.
EMBLEMS = [(393, 1154, 190, 1), (421, 1657, 190, 1)]
# The fist's height as a fraction of the emblem's diameter.
FIST_SCALE = 0.95
# Rows (top-down, source px) where the pole's crossbar is painted across the
# back emblem; left alone so the bar is not overwritten.
PROTECTED_ROWS = (1660, 1700)
SOURCE_PX = 2048
CREAM_LUMINANCE = 0.55
# Source px the erase reaches past the cream, to take the old emblem's soft edge.
ERASE_GROW = 4


def _flatten(path, steps=10):
    """SVG M/L/Q/Z path data -> list of polylines (lists of (x, y))."""
    tokens = path.replace("M", " M ").replace("L", " L ").replace("Q", " Q ").replace("Z", " Z ").split()
    lines, cur, i, cmd = [], None, 0, None
    while i < len(tokens):
        if tokens[i] in "MLQZ":
            cmd = tokens[i]
            i += 1
            if cmd == "Z":
                cur.append(cur[0])
                continue
        if cmd == "M":
            cur = [(float(tokens[i]), float(tokens[i + 1]))]
            lines.append(cur)
            i += 2
            cmd = "L"
        elif cmd == "L":
            cur.append((float(tokens[i]), float(tokens[i + 1])))
            i += 2
        elif cmd == "Q":
            (x0, y0), cx, cy = cur[-1], float(tokens[i]), float(tokens[i + 1])
            x1, y1 = float(tokens[i + 2]), float(tokens[i + 3])
            for s in range(1, steps + 1):
                t = s / steps
                cur.append(((1 - t) ** 2 * x0 + 2 * (1 - t) * t * cx + t * t * x1, (1 - t) ** 2 * y0 + 2 * (1 - t) * t * cy + t * t * y1))
            i += 4
    return lines


def fist_mask(size):
    """A size x size boolean mask of the fist (rows top-down), centred."""
    unit = size * FIST_SCALE / 100.0
    coords = (np.arange(size) + 0.5 - size / 2) / unit
    x, y = np.meshgrid(coords, coords)
    inside = np.zeros((size, size), dtype=bool)
    for poly in _flatten(FIST_SILHOUETTE_PATH):
        for (x0, y0), (x1, y1) in zip(poly, poly[1:]):
            if y0 == y1:
                continue
            crosses = (y0 > y) != (y1 > y)
            xi = x0 + (y - y0) * (x1 - x0) / (y1 - y0)
            inside ^= crosses & (x < xi)
    cut = np.zeros_like(inside)
    for line in _flatten(FIST_CUTS_PATH):
        for (x0, y0), (x1, y1) in zip(line, line[1:]):
            dx, dy = x1 - x0, y1 - y0
            t = np.clip(((x - x0) * dx + (y - y0) * dy) / max(dx * dx + dy * dy, 1e-9), 0, 1)
            cut |= np.hypot(x - (x0 + t * dx), y - (y0 + t * dy)) <= CUT_WIDTH / 2
    return inside & ~cut


def _grow(mask, steps):
    out = mask.copy()
    for _ in range(steps):
        grown = out.copy()
        grown[1:] |= out[:-1]
        grown[:-1] |= out[1:]
        grown[:, 1:] |= out[:, :-1]
        grown[:, :-1] |= out[:, 1:]
        out = grown
    return out


def repaint_emblems(image):
    """Repaints every emblem on a Blender image in place."""
    w, h = image.size
    k = w / SOURCE_PX
    px = np.array(image.pixels[:], dtype=np.float32).reshape(h, w, 4)[::-1].copy()  # top-down
    lum = px[..., :3].mean(axis=2)
    for cx, cy, r, turns in EMBLEMS:
        cx, cy, r = round(cx * k), round(cy * k), round(r * k)
        y0, x0 = cy - r, cx - r
        patch = px[y0:y0 + 2 * r, x0:x0 + 2 * r]
        plum = lum[y0:y0 + 2 * r, x0:x0 + 2 * r]
        yy, xx = np.mgrid[0:2 * r, 0:2 * r]
        disc = np.hypot(xx + 0.5 - r, yy + 0.5 - r) <= r
        rows = yy + y0
        disc &= ~((rows >= PROTECTED_ROWS[0] * k) & (rows < PROTECTED_ROWS[1] * k))
        cream = disc & (plum > CREAM_LUMINANCE)
        edge = _grow(cream, max(1, round(ERASE_GROW * k))) & disc & ~cream
        cloth = disc & ~cream & ~edge
        if not cream.any() or not cloth.any():
            # A re-UV'd or regenerated source: fail the bake, don't paint NaNs.
            raise RuntimeError(f"banner emblem at ({cx}, {cy}) not found; re-measure EMBLEMS")
        cream_rgb = patch[cream][:, :3].mean(axis=0)
        cloth_rgb = patch[cloth][:, :3].mean(axis=0)
        cream_lum, cloth_lum = cream_rgb.mean(), cloth_rgb.mean()
        # Each pixel's grime: its brightness against the mean of what it was.
        # The old emblem's soft edge has no grime of its own: plain cloth.
        grime = np.where(cream, plum / cream_lum, np.where(edge, 1.0, plum / cloth_lum))[..., None]
        fist = np.rot90(fist_mask(2 * r), turns) & disc
        target = np.where(fist[..., None], cream_rgb, cloth_rgb)
        patch[..., :3] = np.where(disc[..., None], np.clip(target * grime, 0, 1), patch[..., :3])
    image.pixels[:] = px[::-1].ravel()
    image.update()
