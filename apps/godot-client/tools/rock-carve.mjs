// Gives the baked rock the build of a mountain. The web client's carve is a
// rounded mound with fine teeth on it; cut into flat faces it stays a mound.
// Here the mound is kept only as the mountain's bulk, and the form is rebuilt
// on it: sharp crests with gullies between them, the carve's own gullies
// deepened, beds of rock that step down the face as ledges, and a foot that
// runs out into a scree slope instead of meeting the ground as a wall.

/** Running mean over `reach` samples each way, rows then columns, `passes` times. */
export const blur = (from, width, depth, reach, passes = 2) => {
  const out = from.slice();
  const line = new Float32Array(Math.max(width, depth));
  for (let pass = 0; pass < passes; pass += 1) {
    for (let r = 0; r < depth; r += 1) {
      for (let c = 0; c < width; c += 1) line[c] = out[r * width + c];
      let sum = 0;
      for (let c = -reach; c <= reach; c += 1) sum += line[Math.max(0, Math.min(width - 1, c))];
      for (let c = 0; c < width; c += 1) {
        out[r * width + c] = sum / (2 * reach + 1);
        sum += line[Math.min(width - 1, c + reach + 1)] - line[Math.max(0, c - reach)];
      }
    }
    for (let c = 0; c < width; c += 1) {
      for (let r = 0; r < depth; r += 1) line[r] = out[r * width + c];
      let sum = 0;
      for (let r = -reach; r <= reach; r += 1) sum += line[Math.max(0, Math.min(depth - 1, r))];
      for (let r = 0; r < depth; r += 1) {
        out[r * width + c] = sum / (2 * reach + 1);
        sum += line[Math.min(depth - 1, r + reach + 1)] - line[Math.max(0, r - reach)];
      }
    }
  }
  return out;
};

const smoothstep = (a, b, v) => {
  const t = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** For every sample, how far inside the rock's foot line it lies, in samples. */
const depthInside = (height, width, depth) => {
  const far = new Float32Array(width * depth);
  const STRAIGHT = 1;
  const SKEW = Math.SQRT2;
  for (let i = 0; i < far.length; i += 1) far[i] = height[i] > 0.02 ? 1e6 : 0;
  const pull = (i, r, c, dr, dc, cost) => {
    const rr = r + dr;
    const cc = c + dc;
    const other = rr < 0 || cc < 0 || rr >= depth || cc >= width ? 0 : far[rr * width + cc];
    if (other + cost < far[i]) far[i] = other + cost;
  };
  for (let r = 0; r < depth; r += 1) {
    for (let c = 0; c < width; c += 1) {
      const i = r * width + c;
      if (far[i] === 0) continue;
      pull(i, r, c, 0, -1, STRAIGHT);
      pull(i, r, c, -1, 0, STRAIGHT);
      pull(i, r, c, -1, -1, SKEW);
      pull(i, r, c, -1, 1, SKEW);
    }
  }
  for (let r = depth - 1; r >= 0; r -= 1) {
    for (let c = width - 1; c >= 0; c -= 1) {
      const i = r * width + c;
      if (far[i] === 0) continue;
      pull(i, r, c, 0, 1, STRAIGHT);
      pull(i, r, c, 1, 0, STRAIGHT);
      pull(i, r, c, 1, 1, SKEW);
      pull(i, r, c, 1, -1, SKEW);
    }
  }
  return far;
};

/** Thickness of one bed of rock, in tiles of rise. The shader paints the same beds. */
export const BED = 0.17;
/** Where a point sits in the beds: whole part is the bed, the rest how far up it. */
export const bedAt = (rise, x, z) => (rise + 0.12 * x - 0.07 * z + 0.05 * Math.sin(x * 1.3 + z * 0.7) + 0.04 * Math.sin(z * 2.1 - x * 0.9 + 1.7)) / BED;

/**
 * Rebuilds `height` (rise in tiles, `cells` samples per tile from tile
 * minX,minZ) in place. `fbm(x, z, octaves, seed)` is the client's noise, 0..1.
 * `knobs` scales each part (1 = as designed, 0 = off): crests, gullies, beds, foot, and `peak` (how far the mound gives way to a peaked build).
 */
export const recarve = ({ height, width, depth, cells, minX, minZ }, fbm, knobs = {}) => {
  const crests = knobs.crests ?? 1;
  const gullies = knobs.gullies ?? 1;
  const beds = knobs.beds ?? 1;
  const foot = knobs.foot ?? 1;
  const peak = knobs.peak ?? 1;
  // The carve's gullies, without the teeth too fine to cut into faces.
  const fine = blur(height, width, depth, Math.max(1, Math.round(cells * 0.075)));
  const bulk = blur(height, width, depth, Math.round(cells * 0.22));
  // The mound stands as a loaf: sheer sides, level top. A mountain climbs
  // from its foot to a summit, so the build is taken from how far inside the
  // foot line a point lies, and the mound only says which summits stand taller.
  const inside = blur(depthInside(height, width, depth), width, depth, Math.round(cells * 0.05));
  for (let r = 0; r < depth; r += 1) {
    for (let c = 0; c < width; c += 1) {
      const i = r * width + c;
      const carved = height[i];
      if (carved <= 0.02) continue;
      const x = minX + c / cells;
      const z = minZ + r / cells;
      // Crest lines: where the bent noise crosses its middle the rock stands in
      // a sharp edge, and falls away to both sides into a gully.
      const wx = x + (fbm(x * 0.9, z * 0.9, 2, 501) - 0.5) * 0.7;
      const wz = z + (fbm(x * 0.9, z * 0.9, 2, 503) - 0.5) * 0.7;
      const main = 1 - Math.abs(fbm(wx * 0.95, wz * 0.95, 2, 511) * 2 - 1);
      const rib = 1 - Math.abs(fbm(wx * 2.9 + 4.3, wz * 2.9 + 9.1, 2, 523) * 2 - 1);
      // One summit stands over the rest: how far in a point counts for is
      // stretched and shrunk over a broad area.
      const reach = (inside[i] / cells) * (0.5 + 1.15 * fbm(x * 0.7 + 2.2, z * 0.7 + 8.4, 2, 551));
      // Up out of the ground it is seated in, a scree slope, then the face.
      // Under a rib the face comes down to the foot as a buttress; between
      // ribs the scree runs up into the gully as a fan.
      const scree = 0.1 + 0.16 * smoothstep(0.15, 0.5, 1 - rib) * foot;
      const far = Math.max(0, reach - scree);
      const climb = 0.13 * smoothstep(0, 0.04, reach) + Math.min(reach, scree) * 0.6 + (2.1 * far) / (1 + 0.4 * far);
      const mound = bulk[i] + (climb * (0.8 + 0.25 * Math.min(1.6, bulk[i])) - bulk[i]) * peak;
      const body = smoothstep(0.06, 0.35, mound);
      let rise = mound * (1 + crests * body * (1.4 * (main - 0.78) + 0.3 * (rib - 0.78)));
      // Low on the flank the crests would shrink with the rock; ribs and
      // buttresses keep a size of their own down to the scree.
      rise += crests * body * 0.3 * (rib - 0.78) * (1 - 0.6 * smoothstep(0.9, 1.6, mound));
      // The carve's own gullies and ribs, which already run down the slope.
      rise += gullies * 1.5 * (fine[i] - bulk[i]) * smoothstep(0.25, 0.6, mound);
      // A gully never cuts through to the ground under the mountain.
      rise = Math.max(0.03, 0.55 * mound, rise);
      // Beds: the face climbs in steps, a level ledge and then a riser. Some
      // faces are cut clean through the beds and stay a plain slab.
      const bedded = beds * body * (0.1 + 0.4 * smoothstep(0.35, 0.65, fbm(x * 0.7 + 11, z * 0.7 + 3, 2, 541)));
      const lay = bedAt(0, x, z) * BED;
      const bed = (rise + lay) / BED;
      const up = bed - Math.floor(bed);
      const stepped = (Math.floor(bed) + smoothstep(0.5, 1, up)) * BED - lay;
      rise += (stepped - rise) * bedded;
      // Crests and beds fade out over the scree at the foot.
      rise += (mound - rise) * foot * (1 - smoothstep(0.1, 0.2, mound));
      if (rise > 1.75) rise = 1.75 + (rise - 1.75) * 0.5;
      height[i] = Math.max(0.021, rise);
    }
  }
};
