// Bakes the Diorama rock for the Godot client: runs the web client's massif
// code (packages/client/src/client-map-3d-diorama: faceted crags carved by
// droplet erosion, then the chipped-rock sculpt) over the mountain tiles of
// the exported world, and writes height, lighting and shade maps to baked/.
//
// Run from the repo root (Node 24+):
//   node apps/godot-client/tools/bake-rock.mjs [minX minZ maxX maxZ]
// Output is not committed (see .gitignore); the client falls back to its
// height-function mountains when baked/ is missing.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { registerHooks } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { blur, recarve } from "./rock-carve.mjs";
import { facetRock } from "./rock-facets.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const client = join(here, "../../../packages/client/src/client-map-3d-diorama");
const shim = pathToFileURL(join(here, "rock-bake-shim.mjs")).href;

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.endsWith("diorama-slice-map.js")) return { url: shim, shortCircuit: true };
    if (specifier.startsWith("./") && specifier.endsWith(".js") && context.parentURL?.includes("client-map-3d-diorama")) {
      return nextResolve(specifier.replace(/\.js$/, ".ts"), context);
    }
    return nextResolve(specifier, context);
  }
});

const meta = JSON.parse(readFileSync(join(here, "../data/world.json"), "utf8"));
const raw = gunzipSync(readFileSync(join(here, "../data/world.bin.gz")));
const size = meta.width * meta.height;
const [minX, minZ, maxX, maxZ] = process.argv.length >= 6 ? process.argv.slice(2, 6).map(Number) : [92, 124, 176, 188];
globalThis.__rockBakeWorld = { width: meta.width, height: meta.height, terrain: raw.subarray(0, size), region: { minX, minZ, maxX, maxZ } };

const { dioramaRockSculptAt } = await import(pathToFileURL(join(client, "diorama-rock-sculpt.ts")).href);
const { dioramaMassifAt, dioramaThinRidgeAt } = await import(pathToFileURL(join(client, "diorama-massif.ts")).href);

const { fbm } = await import(pathToFileURL(join(client, "diorama-noise.ts")).href);
const CELLS = 48;
const sizeX = maxX - minX;
const sizeZ = maxZ - minZ;
const width = sizeX * CELLS + 1;
const depth = sizeZ * CELLS + 1;
console.log(`baking ${sizeX} x ${sizeZ} tiles at ${CELLS} cells per tile (${width} x ${depth})`);
let started = Date.now();
// ROCK_BAKE_CACHE=<folder> keeps the carved rock between runs, so the faces
// can be re-cut without carving again.
const cache = process.env.ROCK_BAKE_CACHE;
const cached = cache !== undefined && existsSync(join(cache, "carved_height.bin"));
if (!cached) dioramaMassifAt(minX, minZ);
console.log(`carved in ${((Date.now() - started) / 1000).toFixed(1)} s`);
started = Date.now();

const fromCache = (name, Type) => {
  const bytes = readFileSync(join(cache, name));
  return new Type(bytes.buffer, bytes.byteOffset, bytes.byteLength / Type.BYTES_PER_ELEMENT).slice();
};
const height = cached ? fromCache("carved_height.bin", Float32Array) : new Float32Array(width * depth);
const shape = cached ? fromCache("carved_shape.bin", Float16Array) : new Float16Array(width * depth * 4);
const tone = cached ? fromCache("carved_tone.bin", Uint8Array) : new Uint8Array(width * depth * 4);
const hash = (x, z, salt) => {
  const h = Math.sin(x * 127.1 + z * 311.7 + salt * 74.7) * 43758.5453;
  return h - Math.floor(h);
};
const smoothstep = (a, b, v) => {
  const t = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
// Fractured slabs: the rock breaks into upright pieces a third of a tile
// across, each standing at its own height with its own lean, so faces between
// them are sheer and the skyline is a saw of unequal spires.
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
const world = globalThis.__rockBakeWorld;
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
const byte = (value) => Math.round(Math.max(0, Math.min(1, value)) * 255);
for (let r = 0; r < (cached ? 0 : depth); r += 1) {
  for (let c = 0; c < width; c += 1) {
    const x = minX + c / CELLS;
    const z = minZ + r / CELLS;
    const sample = dioramaRockSculptAt(x, z);
    const i = r * width + c;
    if (sample.rock < 0.02) continue;
    // One-tile ridges and lone peaks carve low; they stand taller here.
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
    height[i] = rise;
    shape[i * 4 + 3] = sample.layerTone;
    tone[i * 4] = byte(sample.chipTone);
    tone[i * 4 + 1] = byte(sample.rock);
    tone[i * 4 + 2] = byte(dioramaMassifAt(x, z).scree);
    tone[i * 4 + 3] = 255;
  }
}
if (cache !== undefined && !cached) {
  mkdirSync(cache, { recursive: true });
  writeFileSync(join(cache, "carved_height.bin"), Buffer.from(height.buffer));
  writeFileSync(join(cache, "carved_shape.bin"), Buffer.from(shape.buffer));
  writeFileSync(join(cache, "carved_tone.bin"), Buffer.from(tone.buffer));
}
// Crests, gullies, beds and a scree foot on the mound (tools/rock-carve.mjs).
const knob = (name) => Number(process.env[name] ?? 1);
recarve({ height, width, depth, cells: CELLS, minX, minZ }, fbm, { crests: knob("ROCK_CRESTS"), gullies: knob("ROCK_GULLIES"), beds: knob("ROCK_BEDS"), foot: knob("ROCK_FOOT") });
// Flat faces with sharp creases, FACETS across a tile.
const FACETS = Number(process.env.ROCK_FACETS ?? 16);
const facets = facetRock({ height, width, depth, cells: CELLS, minX, minZ, sizeX, sizeZ }, FACETS, Number(process.env.ROCK_SMOOTH ?? 0.3), Number(process.env.ROCK_SNAP ?? 0.1));
const at = (c, r) => height[Math.max(0, Math.min(depth - 1, r)) * width + Math.max(0, Math.min(width - 1, c))];
const ring = (c, r, reach) =>
  (at(c + reach, r) + at(c - reach, r) + at(c, r + reach) + at(c, r - reach) + at(c + reach, r + reach) + at(c - reach, r - reach) + at(c + reach, r - reach) + at(c - reach, r + reach)) / 8;
const unit = (value) => Math.max(0, Math.min(1, value));
const cell = 1 / CELLS;
// The rock's facing with the faces rounded off, half a face across: the shader
// lights gentle bends from this and keeps hard creases only on real edges.
const round = blur(height, width, depth, Math.max(1, Math.round((CELLS / FACETS) * 0.5)));
const rounded = (c, r) => round[Math.max(0, Math.min(depth - 1, r)) * width + Math.max(0, Math.min(width - 1, c))];
for (let r = 0; r < depth; r += 1) {
  for (let c = 0; c < width; c += 1) {
    const i = r * width + c;
    const rise = height[i];
    const dx = (rounded(c + 1, r) - rounded(c - 1, r)) / (2 * cell);
    const dz = (rounded(c, r + 1) - rounded(c, r - 1)) / (2 * cell);
    const length = Math.hypot(dx, 1, dz);
    shape[i * 4] = unit(0.5 - (dx / length) * 0.5);
    shape[i * 4 + 1] = unit(0.5 - (dz / length) * 0.5);
    // Cavity at two sizes: fine cracks and the broad shade of a gully.
    shape[i * 4 + 2] = unit(0.5 + (ring(c, r, 2) - rise) * 3 + (ring(c, r, 7) - rise) * 1.2);
  }
}
console.log(`sculpt baked in ${((Date.now() - started) / 1000).toFixed(1)} s`);
const out = join(here, "../baked");
mkdirSync(out, { recursive: true });
writeFileSync(join(out, "rock_height.bin"), Buffer.from(height.buffer));
writeFileSync(join(out, "rock_shape.bin"), Buffer.from(shape.buffer));
writeFileSync(join(out, "rock_tone.bin"), Buffer.from(tone.buffer));
writeFileSync(join(out, "rock_facets.bin"), Buffer.from(facets.table.buffer));
writeFileSync(
  join(out, "rock.json"),
  JSON.stringify({ minX, minZ, sizeX, sizeZ, width, depth, cells: CELLS, facets: { width: facets.width, depth: facets.depth, originX: facets.originX, originZ: facets.originZ, perTile: facets.perTile } })
);
let peak = 0;
for (const value of height) peak = Math.max(peak, value);
console.log(`highest rock ${peak.toFixed(2)} tiles; wrote ${out}`);
