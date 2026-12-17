// Bakes the Diorama rock for the Godot client's demo world: runs the web
// client's massif code (see tools/rock-sculpt.mjs) over the mountain tiles of
// the exported world, and writes height, lighting and shade maps to baked/.
//
// Run from the repo root (Node 24+):
//   node apps/godot-client/tools/bake-rock.mjs [minX minZ maxX maxZ]
// Output is not committed (see .gitignore); the client falls back to its
// height-function mountains when baked/ is missing. Live worlds use
// tools/bake-rock-chunks.mjs instead.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { loadRockSculpt, shapeFromHeight, toByte } from "./rock-sculpt.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const meta = JSON.parse(readFileSync(join(here, "../data/world.json"), "utf8"));
const raw = gunzipSync(readFileSync(join(here, "../data/world.bin.gz")));
const size = meta.width * meta.height;
const [minX, minZ, maxX, maxZ] = process.argv.length >= 6 ? process.argv.slice(2, 6).map(Number) : [92, 124, 176, 188];
const sculpt = await loadRockSculpt({ width: meta.width, height: meta.height, terrain: raw.subarray(0, size) }, { minX, minZ, maxX, maxZ });

const CELLS = 48;
const sizeX = maxX - minX;
const sizeZ = maxZ - minZ;
const width = sizeX * CELLS + 1;
const depth = sizeZ * CELLS + 1;
console.log(`baking ${sizeX} x ${sizeZ} tiles at ${CELLS} cells per tile (${width} x ${depth})`);
let started = Date.now();
sculpt.carve();
console.log(`carved in ${((Date.now() - started) / 1000).toFixed(1)} s`);
started = Date.now();

const height = new Float32Array(width * depth);
const shape = new Float16Array(width * depth * 4);
const tone = new Uint8Array(width * depth * 4);
for (let r = 0; r < depth; r += 1) {
  for (let c = 0; c < width; c += 1) {
    const cell = sculpt.cellAt(minX + c / CELLS, minZ + r / CELLS);
    if (!cell) continue;
    const i = r * width + c;
    height[i] = cell.rise;
    shape[i * 4 + 3] = cell.layerTone;
    tone[i * 4] = toByte(cell.chipTone);
    tone[i * 4 + 1] = toByte(cell.rock);
    tone[i * 4 + 2] = toByte(cell.scree);
    tone[i * 4 + 3] = 255;
  }
}
shapeFromHeight(height, width, depth, CELLS, shape);
console.log(`sculpt baked in ${((Date.now() - started) / 1000).toFixed(1)} s`);
const out = resolve(here, process.env.ROCK_BAKE_OUT ?? "../baked");
mkdirSync(out, { recursive: true });
writeFileSync(join(out, "rock_height.bin"), Buffer.from(height.buffer));
writeFileSync(join(out, "rock_shape.bin"), Buffer.from(shape.buffer));
writeFileSync(join(out, "rock_tone.bin"), Buffer.from(tone.buffer));
writeFileSync(join(out, "rock.json"), JSON.stringify({ minX, minZ, sizeX, sizeZ, width, depth, cells: CELLS }));
let peak = 0;
for (const value of height) peak = Math.max(peak, value);
console.log(`highest rock ${peak.toFixed(2)} tiles; wrote ${out}`);
