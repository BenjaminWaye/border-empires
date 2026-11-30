// Load test for the open sector listing at the owner's target count
// (decided 2026-11-30: 1,000 open sectors). Run:
//   pnpm --filter @border-empires/sector-control load-test:listing [sectors] [requests] [concurrency]
//
// 1. A board pass: every sector's /sector/board read over real HTTP from a
//    local server that answers each after 20–200 ms, like servers spread
//    over Hetzner regions.
// 2. The listing route on a real port: mixed queries (the whole map in one
//    request, pages, filters) at the given concurrency, with response sizes
//    raw and gzipped and the worst event-loop stall while serving.
// Prints one JSON object; nothing is written.
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { monitorEventLoopDelay, performance } from "node:perf_hooks";
import { gzipSync } from "node:zlib";

import { createHostingHarness, account } from "../hosting-test-support.js";
import { createSectorControlApp } from "../sector-control-app/sector-control-app.js";
import { boardBody, openSectorRecord } from "./sector-board-test-support.js";

const [sectorCount = 1_000, requestCount = 2_000, concurrency = 50] = process.argv.slice(2).map(Number);

const quantile = (sorted: number[], q: number): number => sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))] ?? 0;
const round = (value: number): number => Math.round(value * 10) / 10;

const boardServer = createServer((request, response) => {
  const id = new URL(request.url ?? "/", "http://local").searchParams.get("id") ?? "";
  const index = Number(id.slice(2));
  const houses = index % 51;
  setTimeout(() => {
    response.setHeader("content-type", "application/json");
    response.end(JSON.stringify(boardBody({
      houses, maxHouses: 50, full: houses >= 50, aiHouses: 20, startedAt: 1_700_000_000_000 + index * 60_000, leaderTiles: 50 + index,
      standings: Array.from({ length: 5 }, (_, rank) => ({ rank: rank + 1, name: `House ${index}-${rank}`, score: 1_000 - rank * 50 }))
    })));
  }, 20 + Math.floor(Math.random() * 180));
});
await new Promise<void>((resolve) => boardServer.listen(0, "127.0.0.1", resolve));
const boardPort = (boardServer.address() as AddressInfo).port;

const h = await createHostingHarness();
for (let index = 0; index < sectorCount; index++) {
  h.store.insertSector(openSectorRecord(`s-${index}`, {
    options: { mapStyle: index % 3 === 0 ? "islands" : "continents", mapSize: index % 4 === 0 ? "small" : "standard" },
    openedAt: 1_700_000_000_000 + index * 1_000,
    // One in ten stays private: read for its members, never listed.
    ...(index % 10 === 9 ? { visibility: undefined } : {})
  }));
}
const control = createSectorControlApp({
  store: h.store, payment: h.payment, servers: h.servers, config: h.config, ticketPrivateKeyPem: h.ticketPrivateKeyPem,
  reconcileIntervalMs: 60_000, alert: () => undefined,
  verifyIdToken: async () => account("load"),
  parsePaymentWebhook: async () => undefined,
  boardCache: { boardUrl: (target) => `http://127.0.0.1:${boardPort}/sector/board?id=${target.sectorId}` }
});

const passStart = performance.now();
await control.refreshBoardsOnce();
const boardPassMs = performance.now() - passStart;
const boardStats = (await control.app.inject({ method: "GET", url: "/hosting/health" })).json() as { boards: Record<string, number> };

await control.app.listen({ port: 0, host: "127.0.0.1" });
const apiPort = (control.app.server.address() as AddressInfo).port;
const QUERIES = ["limit=1000", "sort=open&limit=100", "sort=day&limit=100&offset=100", "sort=newest&mapSize=small&limit=100", "hasRoom=1&mapStyle=islands&limit=1000"];

const sizes: Record<string, { raw: number; gzip: number; items: number; parseMs: number }> = {};
for (const query of QUERIES) {
  const text = await (await fetch(`http://127.0.0.1:${apiPort}/hosting/listing?${query}`)).text();
  const parseStart = performance.now();
  const parsed = JSON.parse(text) as { items: unknown[] };
  sizes[query] = { raw: text.length, gzip: gzipSync(text).length, items: parsed.items.length, parseMs: round(performance.now() - parseStart) };
}

const loop = monitorEventLoopDelay({ resolution: 5 });
loop.enable();
const latencies: number[] = [];
let failures = 0;
let next = 0;
const runStart = performance.now();
await Promise.all(Array.from({ length: concurrency }, async () => {
  while (next < requestCount) {
    const query = QUERIES[next++ % QUERIES.length] as string;
    const start = performance.now();
    const response = await fetch(`http://127.0.0.1:${apiPort}/hosting/listing?${query}`);
    await response.arrayBuffer();
    if (response.status !== 200) failures++;
    latencies.push(performance.now() - start);
  }
}));
const runMs = performance.now() - runStart;
loop.disable();
latencies.sort((a, b) => a - b);

console.log(JSON.stringify({
  sectors: sectorCount,
  boardPass: { ms: Math.round(boardPassMs), ...boardStats.boards },
  listing: {
    requests: requestCount, concurrency, failures,
    requestsPerSecond: Math.round(requestCount / (runMs / 1_000)),
    p50Ms: round(quantile(latencies, 0.5)), p95Ms: round(quantile(latencies, 0.95)), p99Ms: round(quantile(latencies, 0.99)), maxMs: round(latencies.at(-1) ?? 0),
    eventLoopMaxStallMs: round(loop.max / 1e6)
  },
  responses: sizes
}, null, 2));

await control.close();
boardServer.close();
