// The carved rock of the Diorama look, as a function of world position: the
// web client's massif code (packages/client/src/client-map-3d-diorama: faceted
// crags carved by droplet erosion, then the chipped-rock sculpt) run over an
// exported world, then stood up into peaks. Shared by tools/bake-rock.mjs (one
// rectangle, the demo world) and tools/bake-rock-chunks.mjs (any world, cut
// into chunks). This is the owner's picked mountain: do not change the maths.
import { registerHooks } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const client = join(here, "../../../packages/client/src/client-map-3d-diorama");
const shim = pathToFileURL(join(here, "rock-bake-shim.mjs")).href;

const hash = (x, z, salt) => {
  const h = Math.sin(x * 127.1 + z * 311.7 + salt * 74.7) * 43758.5453;
  return h - Math.floor(h);
};
const smoothstep = (a, b, v) => {
  const t = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
// Small flat facets: each cell a tilted plane, so a face is cut into angular
// chips with hard creases between them and reads as broken rock up close.
const facetLift = (x, z) => {
  const fx = x * 5.3;
  const fz = z * 5.3;
  const cellX = Math.floor(fx);
  const cellZ = Math.floor(fz);
  let best = 9;
  let value = 0;
  for (let j = -1; j <= 1; j += 1) {
    for (let i = -1; i <= 1; i += 1) {
      const cx = cellX + i;
      const cz = cellZ + j;
      const dx = cx + hash(cx, cz, 401) - fx;
      const dz = cz + hash(cx, cz, 402) - fz;
      const dist = dx * dx + dz * dz;
      if (dist < best) {
        best = dist;
        value = hash(cx, cz, 403) - 0.5 + (hash(cx, cz, 404) - 0.5) * 1.6 * dx + (hash(cx, cz, 405) - 0.5) * 1.6 * dz;
      }
    }
  }
  return value;
};
// Fractured slabs: the rock breaks into upright pieces a third of a tile
// across, each standing at its own height with its own lean, so faces between
// them are sheer and the skyline is a saw of unequal spires.
const slabLift = (x, z) => {
  const fx = x * 1.5;
  const fz = z * 1.5;
  const cellX = Math.floor(fx);
  const cellZ = Math.floor(fz);
  let f1 = 9;
  let f2 = 9;
  let idX = 0;
  let idZ = 0;
  let offX = 0;
  let offZ = 0;
  for (let j = -1; j <= 1; j += 1) {
    for (let i = -1; i <= 1; i += 1) {
      const cx = cellX + i;
      const cz = cellZ + j;
      const dx = cx + hash(cx, cz, 301) - fx;
      const dz = cz + hash(cx, cz, 302) - fz;
      const dist = Math.hypot(dx, dz);
      if (dist < f1) {
        f2 = f1;
        f1 = dist;
        idX = cx;
        idZ = cz;
        offX = dx;
        offZ = dz;
      } else if (dist < f2) f2 = dist;
    }
  }
  const lean = offX * (hash(idX, idZ, 303) - 0.5) + offZ * (hash(idX, idZ, 304) - 0.5);
  return smoothstep(0, 0.16, f2 - f1) * ((hash(idX, idZ, 305) - 0.42) * 0.3 + lean * 1.1);
};

/** Loads the massif code over `world` ({ width, height, terrain }). `carve()`
 *  carves `region` ({ minX, minZ, maxX, maxZ }, in tiles); `carve(other)`
 *  drops that carving and carves another rectangle. `cellAt` reads the
 *  current carving. */
export const loadRockSculpt = async (world, region) => {
  registerHooks({
    resolve(specifier, context, nextResolve) {
      if (specifier.endsWith("diorama-slice-map.js")) return { url: shim, shortCircuit: true };
      if (specifier.startsWith("./") && specifier.endsWith(".js") && context.parentURL?.includes("client-map-3d-diorama")) {
        return nextResolve(specifier.replace(/\.js$/, ".ts"), context);
      }
      return nextResolve(specifier, context);
    }
  });
  globalThis.__rockBakeWorld = { width: world.width, height: world.height, terrain: world.terrain, region };
  const { dioramaRockSculptAt } = await import(pathToFileURL(join(client, "diorama-rock-sculpt.ts")).href);
  const { dioramaMassifAt, dioramaThinRidgeAt } = await import(pathToFileURL(join(client, "diorama-massif.ts")).href);
  const { fbm } = await import(pathToFileURL(join(client, "diorama-noise.ts")).href);
  const isMountain = (tx, tz) => tx >= 0 && tz >= 0 && tx < world.width && tz < world.height && world.terrain[tz * world.width + tx] === 2;
  // Distance in tiles from a point to the nearest ground that is not mountain.
  const insideTiles = (x, z) => {
    const tileX = Math.floor(x);
    const tileZ = Math.floor(z);
    if (!isMountain(tileX, tileZ)) return 0;
    let best = 1;
    for (let dz = -1; dz <= 1; dz += 1) {
      for (let dx = -1; dx <= 1; dx += 1) {
        if (isMountain(tileX + dx, tileZ + dz)) continue;
        const nearX = Math.max(tileX + dx, Math.min(x, tileX + dx + 1));
        const nearZ = Math.max(tileZ + dz, Math.min(z, tileZ + dz + 1));
        best = Math.min(best, Math.hypot(x - nearX, z - nearZ));
      }
    }
    return best;
  };
  /** The rock at a point, or undefined where there is none. */
  const cellAt = (x, z) => {
    const sample = dioramaRockSculptAt(x, z);
    if (sample.rock < 0.02) return undefined;
    // One-tile ridges and lone peaks: summits of different heights along the
    // spine instead of one level wall, and never a needle.
    const thin = dioramaThinRidgeAt(x, z, 1.3);
    const teeth = 1 - Math.abs(fbm(x * 1.2, z * 1.2, 2, 171) * 2 - 1);
    // Along a thin ridge the rock gathers into separate peaks with low saddles.
    const gather = smoothstep(0.3, 0.7, fbm(x * 0.8 + 3.1, z * 0.8 + 7.7, 2, 137));
    let rise = sample.rise * (1 + thin * (gather * 1.3 + teeth * 0.25 - 1.0));
    rise *= 1 - 0.28 * Math.min(1, thin * 1.5);
    // No needles: peaks on a thin ridge stay broader than they are tall.
    if (rise > 0.95) rise = 0.95 + (rise - 0.95) * (1 - 0.7 * Math.min(1, thin * 1.5));
    // A broad block's foot must not follow the straight tile edge: it is
    // worn back by a ragged margin, so the rock rises from an uneven line.
    const ragX = x + (fbm(x * 2.1, z * 2.1, 2, 211) - 0.5) * 0.7;
    const ragZ = z + (fbm(x * 2.1, z * 2.1, 2, 223) - 0.5) * 0.7;
    // Rock outside the mountain's own tiles goes too, or it stands as a
    // straight rim round a trench. A thin ridge keeps a narrower margin.
    const inside = insideTiles(ragX, ragZ);
    rise *= smoothstep(0.0, 0.3 - 0.16 * Math.min(1, thin * 1.4), inside) ** 0.7;
    // One spine: a broad block climbs toward its middle.
    rise *= 1 + 0.3 * smoothstep(0.35, 1, inside) * (1 - Math.min(1, thin * 1.5));
    // Steeper toward the top, then broken into slabs.
    rise *= 1 + 0.22 * smoothstep(0.5, 1.5, rise);
    rise = Math.max(0, rise + smoothstep(0.22, 0.8, rise) * (0.33 + 0.2 * rise) * (1 - 0.3 * thin) * slabLift(x, z));
    rise = Math.max(0, rise + smoothstep(0.2, 0.6, rise) * 0.1 * facetLift(x, z));
    // Last word on needles: a thin ridge tops out low.
    if (rise > 1.1) rise = 1.1 + (rise - 1.1) * (1 - 0.85 * Math.min(1, thin * 1.5));
    // Weight over height: the tallest summits are held down.
    if (rise > 1.7) rise = 1.7 + (rise - 1.7) * 0.55;
    return { rise, layerTone: sample.layerTone, chipTone: sample.chipTone, rock: sample.rock, scree: dioramaMassifAt(x, z).scree };
  };
  let carvings = 0;
  const carve = (other) => {
    if (other) {
      carvings += 1;
      globalThis.__rockBakeWorld.region = other;
      globalThis.__rockBakeWorld.layout = `godot:${carvings}`;
    }
    dioramaMassifAt(globalThis.__rockBakeWorld.region.minX, globalThis.__rockBakeWorld.region.minZ);
  };
  return { carve, cellAt, isMountain };
};

const unit = (value) => Math.max(0, Math.min(1, value));

/** Surface direction and cavity from a height grid, into `shape` (4 floats a
 *  cell: normal x, normal z, cavity; the fourth is left alone). `cells` is
 *  grid points per tile. Edges repeat the outermost row. */
export const shapeFromHeight = (height, width, depth, cells, shape) => {
  const at = (c, r) => height[Math.max(0, Math.min(depth - 1, r)) * width + Math.max(0, Math.min(width - 1, c))];
  const ring = (c, r, reach) =>
    (at(c + reach, r) + at(c - reach, r) + at(c, r + reach) + at(c, r - reach) + at(c + reach, r + reach) + at(c - reach, r - reach) + at(c + reach, r - reach) + at(c - reach, r + reach)) / 8;
  const cell = 1 / cells;
  for (let r = 0; r < depth; r += 1) {
    for (let c = 0; c < width; c += 1) {
      const i = r * width + c;
      const rise = height[i];
      const dx = (at(c + 1, r) - at(c - 1, r)) / (2 * cell);
      const dz = (at(c, r + 1) - at(c, r - 1)) / (2 * cell);
      const length = Math.hypot(dx, 1, dz);
      shape[i * 4] = unit(0.5 - (dx / length) * 0.5);
      shape[i * 4 + 1] = unit(0.5 - (dz / length) * 0.5);
      // Cavity at two sizes: fine cracks and the broad shade of a gully.
      shape[i * 4 + 2] = unit(0.5 + (ring(c, r, 2) - rise) * 3 + (ring(c, r, 7) - rise) * 1.2);
    }
  }
};

export const toByte = (value) => Math.round(unit(value) * 255);
