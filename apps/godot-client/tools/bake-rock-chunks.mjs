// Bakes the carved Diorama rock for a whole world, cut into chunks the Godot
// client streams in (scripts/rock_chunks.gd). Same carve and sculpt as
// tools/bake-rock.mjs (see tools/rock-sculpt.mjs); only the packaging differs.
//
// Run from the repo root (Node 24+):
//   node apps/godot-client/tools/bake-rock-chunks.mjs <world> [--out=<folder>]
//       [--region=minX,minZ,maxX,maxZ] [--levels=4] [--zstd=12]
// <world> is a world export (data/world-22-continents.json, with its .bin.gz
// beside it), a saved /world-layers reply, or that route's URL, e.g.
//   http://127.0.0.1:3101/world-layers?seed=22&style=continents&version=14
//
// The erosion cannot be carved piece by piece and still match at the seams
// (its droplets come from one random sequence over the carved rectangle), and
// a whole world in one piece needs gigabytes. So each mountain range is carved
// on its own: ranges more than eight tiles apart cannot touch each other's
// rock or water. --region carves one rectangle in one piece instead (as
// tools/bake-rock.mjs does). Everything after the carve depends only on
// position, and is cut up:
//   level 0: 48 points a tile, chunks of 8 x 8 tiles    (close views)
//   level 1: 24 points a tile, chunks of 16 x 16 tiles
//   level 2: 12 points a tile, chunks of 32 x 32 tiles
//   level 3:  6 points a tile, chunks of 64 x 64 tiles  (the whole map in view)
// Each level halves the one above (maps filtered, heights picked), so a chunk
// never holds more than 389 x 389 points. A chunk is cropped to its mountain
// tiles plus one tile round them, carries a margin of two points so lighting
// matches across seams, and is stored zstd-compressed. Chunks without
// mountains are not written. coarse.bin is the rock's height over the whole
// world at 4 points a tile, for picking and for keeping trees off the rock.
import { readFileSync, writeFileSync, mkdirSync, rmSync } from "node:fs";
import { gunzipSync, zstdCompressSync, constants } from "node:zlib";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { loadRockSculpt, shapeFromHeight, toByte } from "./rock-sculpt.mjs";

const CELLS = 48;
const CHUNK = 8;
const MARGIN = 2;
/** Heights are stored as 16-bit steps of 1/8192 tile (rock up to 8 tiles). */
const HEIGHT_SCALE = 8192;
const COARSE_CELLS = 4;
/** The low-detail height is a byte in steps of 1/40 tile; any rock is at least 1. */
const COARSE_SCALE = 40;
/** Sculpted this far past a top chunk, so margins, filters and the cavity
 *  ring never read an edge: one tile, and eight points for the ring. */
const PAD_TILES = 1;
const PAD_RING = 8;
/** Mountain tiles this close (in tiles, either axis) are one range. */
const RANGE_GAP = 8;

const here = dirname(fileURLToPath(import.meta.url));
const flags = Object.fromEntries(process.argv.slice(3).filter((arg) => arg.startsWith("--")).map((arg) => arg.slice(2).split("=")));
const source = process.argv[2];
if (!source) throw new Error("usage: bake-rock-chunks.mjs <world.json | world-layers url> [--out=] [--region=] [--levels=] [--zstd=]");

const loadWorld = async () => {
  const text = /^https?:/.test(source) ? await (await fetch(source)).text() : readFileSync(source, "utf8");
  const meta = JSON.parse(text);
  const raw = meta.data ? gunzipSync(Buffer.from(meta.data, "base64")) : gunzipSync(readFileSync(source.replace(/\.json$/, ".bin.gz")));
  return { width: meta.width, height: meta.height, seed: meta.seed, mapStyle: meta.mapStyle ?? "continents", worldgenVersion: meta.worldgenVersion ?? 0, terrain: raw.subarray(0, meta.width * meta.height) };
};

const world = await loadWorld();
const levels = Number(flags.levels ?? 4);
const zstdLevel = Number(flags.zstd ?? 12);
const top = CHUNK << (levels - 1);
const [minX, minZ, maxX, maxZ] = flags.region ? flags.region.split(",").map(Number) : [0, 0, world.width, world.height];
const out = resolve(flags.out ?? join(here, `../rock_chunks/world-${world.seed}-${world.mapStyle}-v${world.worldgenVersion}`));
const sculpt = await loadRockSculpt(world, { minX, minZ, maxX, maxZ });
const mountain = sculpt.isMountain;
const nearMountain = (tx, tz, reach) => {
  for (let dz = -reach; dz <= reach; dz += 1) for (let dx = -reach; dx <= reach; dx += 1) if (mountain(tx + dx, tz + dz)) return true;
  return false;
};
/** Tiles that can hold rock: a mountain tile or one beside it. */
const rockTile = (tx, tz) => tx >= minX && tz >= minZ && tx < maxX && tz < maxZ && nearMountain(tx, tz, 1);
/** [x0, z0, x1, z1) of the rock tiles in a square of tiles, or undefined. */
const rockBounds = (tx0, tz0, size) => {
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (let tz = tz0; tz < tz0 + size; tz += 1) {
    for (let tx = tx0; tx < tx0 + size; tx += 1) {
      if (!rockTile(tx, tz)) continue;
      x0 = Math.min(x0, tx); z0 = Math.min(z0, tz); x1 = Math.max(x1, tx + 1); z1 = Math.max(z1, tz + 1);
    }
  }
  return x1 > x0 ? [x0, z0, x1, z1] : undefined;
};

/** Mountain ranges: groups of mountain tiles more than RANGE_GAP tiles from
 *  any other group, each with the rectangle to carve (the range and a
 *  surround for its scree and water). */
const ranges = () => {
  const label = new Int32Array(world.width * world.height).fill(-1);
  const found = [];
  const reach = RANGE_GAP / 2;
  for (let start = 0; start < label.length; start += 1) {
    if (world.terrain[start] !== 2 || label[start] >= 0) continue;
    const range = { tiles: [], minX: Infinity, minZ: Infinity, maxX: -Infinity, maxZ: -Infinity };
    const stack = [start];
    label[start] = found.length;
    while (stack.length > 0) {
      const at = stack.pop();
      const x = at % world.width;
      const z = (at - x) / world.width;
      range.tiles.push(x, z);
      range.minX = Math.min(range.minX, x); range.minZ = Math.min(range.minZ, z); range.maxX = Math.max(range.maxX, x + 1); range.maxZ = Math.max(range.maxZ, z + 1);
      for (let dz = -RANGE_GAP; dz <= RANGE_GAP; dz += 1) {
        for (let dx = -RANGE_GAP; dx <= RANGE_GAP; dx += 1) {
          const next = (z + dz) * world.width + x + dx;
          if (!mountain(x + dx, z + dz) || label[next] >= 0) continue;
          label[next] = found.length;
          stack.push(next);
        }
      }
    }
    found.push({ tiles: range.tiles, region: { minX: Math.max(0, range.minX - reach), minZ: Math.max(0, range.minZ - reach), maxX: Math.min(world.width, range.maxX + reach), maxZ: Math.min(world.height, range.maxZ + reach) } });
  }
  return found;
};

let mountains = 0;
for (let i = 0; i < world.width * world.height; i += 1) if (world.terrain[i] === 2) mountains += 1;
console.log(`world ${world.width} x ${world.height}, seed ${world.seed} ${world.mapStyle} v${world.worldgenVersion}: ${mountains} mountain tiles`);

// Step 1: carve and sculpt, range by range, into one block of full-detail
// points per tile (only tiles that hold rock get a block).
const blocks = new Map();
const blockOf = (tx, tz) => {
  const key = tz * world.width + tx;
  let block = blocks.get(key);
  if (!block) {
    block = { height: new Float32Array(CELLS * CELLS), layer: new Float16Array(CELLS * CELLS), chip: new Uint8Array(CELLS * CELLS) };
    blocks.set(key, block);
  }
  return block;
};
const seconds = { carve: 0, sculpt: 0, shape: 0, reduce: 0, pack: 0 };
let sculpted = 0;
let peak = 0;
let carvedTiles = 0;
const sculptTile = (tx, tz) => {
  for (let r = 0; r < CELLS; r += 1) {
    for (let c = 0; c < CELLS; c += 1) {
      const cell = sculpt.cellAt(tx + c / CELLS, tz + r / CELLS);
      if (!cell) continue;
      const block = blockOf(tx, tz);
      block.height[r * CELLS + c] = cell.rise;
      block.layer[r * CELLS + c] = cell.layerTone;
      block.chip[r * CELLS + c] = toByte(cell.chipTone);
      sculpted += 1;
      peak = Math.max(peak, cell.rise);
    }
  }
};
let started = Date.now();
if (flags.region) {
  sculpt.carve();
  seconds.carve = (Date.now() - started) / 1000;
  carvedTiles = (maxX - minX) * (maxZ - minZ);
  started = Date.now();
  for (let tz = minZ - 2; tz < maxZ + 2; tz += 1) for (let tx = minX - 2; tx < maxX + 2; tx += 1) if (tx >= 0 && tz >= 0 && tx < world.width && tz < world.height && nearMountain(tx, tz, 2)) sculptTile(tx, tz);
  seconds.sculpt = (Date.now() - started) / 1000;
} else {
  const found = ranges();
  for (const range of found) {
    started = Date.now();
    sculpt.carve(range.region);
    seconds.carve += (Date.now() - started) / 1000;
    carvedTiles += (range.region.maxX - range.region.minX) * (range.region.maxZ - range.region.minZ);
    started = Date.now();
    const done = new Set();
    for (let i = 0; i < range.tiles.length; i += 2) {
      for (let dz = -2; dz <= 2; dz += 1) {
        for (let dx = -2; dx <= 2; dx += 1) {
          const tx = range.tiles[i] + dx;
          const tz = range.tiles[i + 1] + dz;
          if (tx < 0 || tz < 0 || tx >= world.width || tz >= world.height || done.has(tz * world.width + tx)) continue;
          done.add(tz * world.width + tx);
          sculptTile(tx, tz);
        }
      }
    }
    seconds.sculpt += (Date.now() - started) / 1000;
  }
  console.log(`${found.length} mountain ranges, the largest ${Math.max(...found.map((range) => range.tiles.length / 2))} tiles`);
}
console.log(`carved ${carvedTiles} tiles in ${seconds.carve.toFixed(1)} s, sculpted ${blocks.size} tiles in ${seconds.sculpt.toFixed(1)} s (${(process.memoryUsage().rss / 2 ** 30).toFixed(1)} GB in use)`);

// Step 2: assemble the blocks into each top chunk, light it, and cut it up.
rmSync(out, { recursive: true, force: true });
for (let level = 0; level < levels; level += 1) mkdirSync(join(out, `L${level}`), { recursive: true });
const coarseWidth = world.width * COARSE_CELLS + 1;
const coarse = new Uint8Array(coarseWidth * (world.height * COARSE_CELLS + 1));
const index = Array.from({ length: levels }, () => []);
const bytes = new Array(levels).fill(0);
const rawBytes = new Array(levels).fill(0);
/** Halves a grid of `channels` values a point: each kept point is the
 *  weighted mean (1 2 1) of its neighbourhood, edges repeated. */
const halve = (grid, width, depth, channels, Type) => {
  const w = (width - 1) / 2 + 1;
  const d = (depth - 1) / 2 + 1;
  const half = new Type(w * d * channels);
  const weights = [0.25, 0.5, 0.25];
  for (let r = 0; r < d; r += 1) {
    for (let c = 0; c < w; c += 1) {
      for (let k = 0; k < channels; k += 1) {
        let sum = 0;
        for (let b = -1; b <= 1; b += 1) {
          const row = Math.max(0, Math.min(depth - 1, r * 2 + b)) * width;
          for (let a = -1; a <= 1; a += 1) sum += grid[(row + Math.max(0, Math.min(width - 1, c * 2 + a))) * channels + k] * weights[a + 1] * weights[b + 1];
        }
        half[(r * w + c) * channels + k] = Type === Uint8Array ? Math.round(sum) : sum;
      }
    }
  }
  return half;
};
/** Keeps every second point of a grid. */
const pick = (grid, width, depth) => {
  const w = (width - 1) / 2 + 1;
  const d = (depth - 1) / 2 + 1;
  const half = new Float32Array(w * d);
  for (let r = 0; r < d; r += 1) for (let c = 0; c < w; c += 1) half[r * w + c] = grid[r * 2 * width + c * 2];
  return half;
};

/** Writes one chunk: `grid` holds the level's maps from point (originX,
 *  originZ), counted in that level's points from the world's corner. */
const writeChunk = (level, cx, cz, grid, originX, originZ) => {
  const size = CHUNK << level;
  const cells = CELLS >> level;
  const bounds = rockBounds(cx * size, cz * size, size);
  if (!bounds) return;
  const [x0, z0, x1, z1] = bounds;
  const w = (x1 - x0) * cells + 1 + MARGIN * 2;
  const h = (z1 - z0) * cells + 1 + MARGIN * 2;
  const raw = Buffer.alloc(32 + w * h * 11);
  raw.write("BRC1", 0, "latin1");
  raw.writeUInt16LE(level, 4); raw.writeUInt16LE(cells, 6);
  raw.writeInt32LE(x0, 8); raw.writeInt32LE(z0, 12);
  raw.writeUInt16LE(x1 - x0, 16); raw.writeUInt16LE(z1 - z0, 18);
  raw.writeUInt16LE(MARGIN, 20); raw.writeUInt16LE(w, 22); raw.writeUInt16LE(h, 24);
  const heightOut = new Uint16Array(w * h);
  const shapeOut = new Float16Array(w * h * 4);
  const toneOut = new Uint8Array(w * h);
  for (let r = 0; r < h; r += 1) {
    const from = (z0 * cells - MARGIN + r - originZ) * grid.width + (x0 * cells - MARGIN - originX);
    for (let c = 0; c < w; c += 1) {
      const i = r * w + c;
      heightOut[i] = Math.min(65535, Math.round(grid.height[from + c] * HEIGHT_SCALE));
      toneOut[i] = grid.tone[from + c];
    }
    shapeOut.set(grid.shape.subarray(from * 4, (from + w) * 4), r * w * 4);
  }
  Buffer.from(heightOut.buffer).copy(raw, 32);
  Buffer.from(shapeOut.buffer).copy(raw, 32 + w * h * 2);
  Buffer.from(toneOut.buffer).copy(raw, 32 + w * h * 10);
  const packed = zstdCompressSync(raw, { params: { [constants.ZSTD_c_compressionLevel]: zstdLevel } });
  const head = Buffer.alloc(4);
  head.writeUInt32LE(raw.length, 0);
  writeFileSync(join(out, `L${level}`, `${cx}_${cz}.rock`), Buffer.concat([head, packed]));
  index[level].push(cx, cz);
  bytes[level] += packed.length + 4;
  rawBytes[level] += raw.length;
};

for (let topZ = Math.floor(minZ / top) * top; topZ < maxZ; topZ += top) {
  for (let topX = Math.floor(minX / top) * top; topX < maxX; topX += top) {
    if (!rockBounds(topX, topZ, top)) continue;
    started = Date.now();
    // Full-detail maps over the top chunk and its surround, in points from
    // the world's corner (48 a tile).
    const originX = (topX - PAD_TILES) * CELLS - PAD_RING;
    const originZ = (topZ - PAD_TILES) * CELLS - PAD_RING;
    const width = (top + PAD_TILES * 2) * CELLS + 1 + PAD_RING * 2;
    let grid = { width, depth: width, height: new Float32Array(width * width), shape: new Float16Array(width * width * 4), tone: new Uint8Array(width * width) };
    for (let tz = topZ - PAD_TILES - 1; tz <= topZ + top + PAD_TILES; tz += 1) {
      for (let tx = topX - PAD_TILES - 1; tx <= topX + top + PAD_TILES; tx += 1) {
        const block = tx >= 0 && tz >= 0 && tx < world.width && tz < world.height ? blocks.get(tz * world.width + tx) : undefined;
        if (!block) continue;
        for (let r = Math.max(0, originZ - tz * CELLS); r < CELLS && tz * CELLS + r - originZ < width; r += 1) {
          const to = (tz * CELLS + r - originZ) * width + tx * CELLS - originX;
          for (let c = Math.max(0, originX - tx * CELLS); c < CELLS && tx * CELLS + c - originX < width; c += 1) {
            grid.height[to + c] = block.height[r * CELLS + c];
            grid.shape[(to + c) * 4 + 3] = block.layer[r * CELLS + c];
            grid.tone[to + c] = block.chip[r * CELLS + c];
          }
        }
      }
    }
    shapeFromHeight(grid.height, width, width, CELLS, grid.shape);
    seconds.shape += (Date.now() - started) / 1000;
    for (let tz = Math.max(topZ, 0) * COARSE_CELLS; tz <= Math.min(topZ + top, world.height) * COARSE_CELLS; tz += 1) {
      for (let tx = Math.max(topX, 0) * COARSE_CELLS; tx <= Math.min(topX + top, world.width) * COARSE_CELLS; tx += 1) {
        const rise = grid.height[(tz * (CELLS / COARSE_CELLS) - originZ) * width + tx * (CELLS / COARSE_CELLS) - originX];
        coarse[tz * coarseWidth + tx] = rise < 0.005 ? 0 : Math.max(1, Math.min(255, Math.round(rise * COARSE_SCALE)));
      }
    }
    for (let level = 0; level < levels; level += 1) {
      const size = CHUNK << level;
      started = Date.now();
      for (let cz = topZ / size; cz < (topZ + top) / size; cz += 1) for (let cx = topX / size; cx < (topX + top) / size; cx += 1) writeChunk(level, cx, cz, grid, originX >> level, originZ >> level);
      seconds.pack += (Date.now() - started) / 1000;
      if (level === levels - 1) break;
      started = Date.now();
      grid = { width: (grid.width - 1) / 2 + 1, depth: (grid.depth - 1) / 2 + 1, height: pick(grid.height, grid.width, grid.depth), shape: halve(grid.shape, grid.width, grid.depth, 4, Float16Array), tone: halve(grid.tone, grid.width, grid.depth, 1, Uint8Array) };
      seconds.reduce += (Date.now() - started) / 1000;
    }
  }
}

const coarsePacked = zstdCompressSync(Buffer.from(coarse.buffer), { params: { [constants.ZSTD_c_compressionLevel]: 19 } });
const coarseHead = Buffer.alloc(4);
coarseHead.writeUInt32LE(coarse.length, 0);
writeFileSync(join(out, "coarse.bin"), Buffer.concat([coarseHead, coarsePacked]));
writeFileSync(join(out, ".gdignore"), "");
writeFileSync(join(out, "index.json"), JSON.stringify({
  format: 1, seed: world.seed, mapStyle: world.mapStyle, worldgenVersion: world.worldgenVersion, width: world.width, height: world.height,
  region: [minX, minZ, maxX, maxZ], cells: CELLS, chunkTiles: CHUNK, levels, margin: MARGIN, heightScale: HEIGHT_SCALE,
  coarse: { file: "coarse.bin", cells: COARSE_CELLS, scale: COARSE_SCALE }, chunks: index
}));
const mb = (value) => (value / 2 ** 20).toFixed(1);
console.log(`${sculpted} rock points; shape ${seconds.shape.toFixed(1)} s, reduce ${seconds.reduce.toFixed(1)} s, pack ${seconds.pack.toFixed(1)} s`);
for (let level = 0; level < levels; level += 1) console.log(`level ${level}: ${index[level].length / 2} chunks, ${mb(bytes[level])} MB (${mb(rawBytes[level])} MB unpacked)`);
console.log(`coarse ${mb(coarsePacked.length)} MB; total ${mb(bytes.reduce((a, b) => a + b, 0) + coarsePacked.length)} MB; highest rock ${peak.toFixed(2)} tiles; wrote ${out}`);
