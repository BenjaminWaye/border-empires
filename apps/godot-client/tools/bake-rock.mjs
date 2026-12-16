// Bakes the Diorama rock for the Godot client: runs the web client's massif
// code (packages/client/src/client-map-3d-diorama: faceted crags carved by
// droplet erosion, then the chipped-rock sculpt) over the mountain tiles of
// the exported world, and writes height, lighting and shade maps to baked/.
//
// Run from the repo root (Node 24+):
//   node apps/godot-client/tools/bake-rock.mjs [minX minZ maxX maxZ]
// Output is not committed (see .gitignore); the client falls back to its
// height-function mountains when baked/ is missing.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { registerHooks } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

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
dioramaMassifAt(minX, minZ);
console.log(`carved in ${((Date.now() - started) / 1000).toFixed(1)} s`);
started = Date.now();

const height = new Float32Array(width * depth);
const shape = new Float16Array(width * depth * 4);
const tone = new Uint8Array(width * depth * 4);
const byte = (value) => Math.round(Math.max(0, Math.min(1, value)) * 255);
for (let r = 0; r < depth; r += 1) {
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
    let rise = sample.rise * (1 + thin * (fbm(x * 0.55, z * 0.55, 2, 137) * 1.5 - 0.6));
    const cap = 1.25;
    if (rise > cap) rise = cap + (rise - cap) * (1 - 0.65 * Math.min(1, thin * 1.5));
    height[i] = rise;
    shape[i * 4 + 3] = sample.layerTone;
    tone[i * 4] = byte(sample.chipTone);
    tone[i * 4 + 1] = byte(sample.rock);
    tone[i * 4 + 2] = byte(dioramaMassifAt(x, z).scree);
    tone[i * 4 + 3] = 255;
  }
}
const at = (c, r) => height[Math.max(0, Math.min(depth - 1, r)) * width + Math.max(0, Math.min(width - 1, c))];
const ring = (c, r, reach) =>
  (at(c + reach, r) + at(c - reach, r) + at(c, r + reach) + at(c, r - reach) + at(c + reach, r + reach) + at(c - reach, r - reach) + at(c + reach, r - reach) + at(c - reach, r + reach)) / 8;
const unit = (value) => Math.max(0, Math.min(1, value));
const cell = 1 / CELLS;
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
console.log(`sculpt baked in ${((Date.now() - started) / 1000).toFixed(1)} s`);
const out = join(here, "../baked");
mkdirSync(out, { recursive: true });
writeFileSync(join(out, "rock_height.bin"), Buffer.from(height.buffer));
writeFileSync(join(out, "rock_shape.bin"), Buffer.from(shape.buffer));
writeFileSync(join(out, "rock_tone.bin"), Buffer.from(tone.buffer));
writeFileSync(join(out, "rock.json"), JSON.stringify({ minX, minZ, sizeX, sizeZ, width, depth, cells: CELLS }));
let peak = 0;
for (const value of height) peak = Math.max(peak, value);
console.log(`highest rock ${peak.toFixed(2)} tiles; wrote ${out}`);
