// Dumps one real Border Empires world (the same worldgen the simulation and the
// worldgen lab use) into data/world.bin.gz + data/world.json for the Godot client.
//
// Run from the repo root (after `pnpm --filter @border-empires/shared --filter
// @border-empires/game-domain build`):
//   apps/realtime-gateway/node_modules/.bin/tsx apps/godot-client/tools/export-world.mts [seed] [continents|islands] [file name]
import { writeFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { WorkerRequest, WorkerResponse } from "../../worldgen-lab/src/worker.js";

type WorkerScope = {
  onmessage: ((event: { data: WorkerRequest }) => void) | null;
  postMessage: (message: { kind: string }) => void;
};

const seed = Number(process.argv[2] ?? 20261212);
const mapStyle = process.argv[3] === "islands" ? "islands" : "continents";
// A fourth argument names the files, e.g. world-22-continents for the live
// client, which picks its world by the server's seed and map style.
const baseName = process.argv[4] ?? "world";
const outDir = join(dirname(fileURLToPath(import.meta.url)), "..", "data");

let done: WorkerResponse | undefined;
const scope: WorkerScope = {
  onmessage: null,
  postMessage: (message) => {
    if (message.kind === "done") done = message as WorkerResponse;
  }
};
(globalThis as unknown as { self: WorkerScope }).self = scope;

// The lab worker is the one place that already assembles every worldgen layer
// with production placement code, so reuse it rather than fork that logic.
await import("../../worldgen-lab/src/worker.js");
scope.onmessage?.({ data: { seed, mapStyle } });
if (!done) throw new Error("worldgen worker did not finish");

const shared = await import("../../../packages/shared/src/world-size.js");
const width = shared.WORLD_WIDTH;
const height = shared.WORLD_HEIGHT;
const layers = [done.terrain, done.biome, done.region, done.shade, done.hills, done.resourceLayer];
const raw = Buffer.concat(layers.map((layer) => Buffer.from(layer.buffer, layer.byteOffset, layer.byteLength)));
writeFileSync(join(outDir, `${baseName}.bin.gz`), gzipSync(raw, { level: 9 }));
writeFileSync(
  join(outDir, `${baseName}.json`),
  JSON.stringify({
    width,
    height,
    seed: done.actualSeed,
    mapStyle: done.mapStyle,
    layers: ["terrain", "biome", "region", "shade", "hills", "resource"],
    towns: [...done.townIndices],
    docks: [...done.dockSiteIndices],
    spawnSites: [...done.spawnSiteIndices],
    wonders: done.wonders,
    rivers: done.rivers
  })
);
console.log(`world ${width}x${height} seed ${done.actualSeed}: land ${done.landCount}, towns ${done.townCount}, docks ${done.dockCount}, rivers ${done.rivers.length}, wonders ${done.wonders.length}`);
