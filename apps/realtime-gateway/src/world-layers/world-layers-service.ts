import { Worker } from "node:worker_threads";
import { resolveWorkerEntryUrl, resolveWorkerExecArgv } from "../../../simulation/src/resolve-worker-entry/resolve-worker-entry.js";
import type { WorldLayersRequest } from "./world-layers.js";

export type WorldLayersResult = { status: "ok"; json: string } | { status: "busy" } | { status: "failed"; error: string };

export type WorldLayersService = {
  get: (request: WorldLayersRequest) => Promise<WorldLayersResult>;
  counters: () => { builds: number; cacheHits: number; busyRejections: number; failures: number; wrongSeason: number };
  /** Counts a request for a world this gateway is not running. */
  noteWrongSeason: () => void;
  /** Starts and ends with a newline, like the other sources /metrics appends. */
  renderPrometheus: () => string;
};

export type WorldLayersBuilder = (request: WorldLayersRequest) => Promise<string>;

const CACHE_LIMIT = 4;
// A build takes about three seconds; one that has not answered by now is stuck.
const BUILD_TIMEOUT_MS = 30_000;
const WORKER_MAX_OLD_GEN_MB = 256;
// The route is public (the layers are a pure function of a seed the web client
// already holds), so uncached builds are rationed: one at a time, and no more
// than one start per cooldown. A season's layers are cached, so normal play
// builds once per gateway boot.
const DEFAULT_COOLDOWN_MS = 10_000;
// The route checks the seed against the running season but cannot check the
// style and version (the season summary does not carry them), so once a seed
// has a cached map, building another variant of it waits this long. Cycling
// the ~28 style/version pairs of the live seed then costs one build per ten
// minutes instead of one per cooldown.
const DEFAULT_VARIANT_COOLDOWN_MS = 10 * 60_000;

const keyOf = (request: WorldLayersRequest): string => `${request.seed}:${request.mapStyle}:${request.worldgenVersion}`;

// One short-lived worker per build: nothing stays in memory between seasons
// except the cached JSON (about 100 KB each).
export const buildWorldLayersInWorker: WorldLayersBuilder = (request) =>
  new Promise<string>((resolve, reject) => {
    const script = resolveWorkerEntryUrl("./world-layers-worker.js", import.meta.url);
    const worker = new Worker(script, { execArgv: resolveWorkerExecArgv(script), resourceLimits: { maxOldGenerationSizeMb: WORKER_MAX_OLD_GEN_MB } });
    let settled = false;
    const finish = (run: () => void): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      run();
      void worker.terminate();
    };
    const timer = setTimeout(() => finish(() => reject(new Error("world layers build timed out"))), BUILD_TIMEOUT_MS);
    worker.on("message", (msg: { json?: string; error?: string }) => {
      if (typeof msg.json === "string") finish(() => resolve(msg.json as string));
      else finish(() => reject(new Error(msg.error ?? "world layers worker returned nothing")));
    });
    worker.on("error", (error) => finish(() => reject(error)));
    worker.on("exit", (code) => finish(() => reject(new Error(`world layers worker exited with code ${code}`))));
    worker.postMessage({ id: 1, request });
  });

export const createWorldLayersService = (
  build: WorldLayersBuilder = buildWorldLayersInWorker,
  options: { cooldownMs?: number; variantCooldownMs?: number; now?: () => number } = {}
): WorldLayersService => {
  const cooldownMs = options.cooldownMs ?? DEFAULT_COOLDOWN_MS;
  const variantCooldownMs = options.variantCooldownMs ?? DEFAULT_VARIANT_COOLDOWN_MS;
  const now = options.now ?? Date.now;
  const variantBuiltAt = new Map<number, number>();
  const seedCached = (seed: number): boolean => [...cache.keys()].some((key) => key.startsWith(`${seed}:`));
  const cache = new Map<string, string>();
  const inFlight = new Map<string, Promise<WorldLayersResult>>();
  const counts = { builds: 0, cacheHits: 0, busyRejections: 0, failures: 0, wrongSeason: 0 };
  let lastStartAt = Number.NEGATIVE_INFINITY;

  return {
    counters: () => ({ ...counts }),
    noteWrongSeason: () => {
      counts.wrongSeason += 1;
    },
    renderPrometheus: () =>
      "\n" +
      ["# TYPE gateway_world_layers_total counter", ...Object.entries(counts).map(([outcome, total]) => `gateway_world_layers_total{outcome="${outcome}"} ${total}`)].join("\n") +
      "\n",
    get: (request) => {
      const key = keyOf(request);
      const cached = cache.get(key);
      if (cached !== undefined) {
        counts.cacheHits += 1;
        // Least recently used goes first, so the map players keep asking for stays.
        cache.delete(key);
        cache.set(key, cached);
        return Promise.resolve({ status: "ok", json: cached });
      }
      const running = inFlight.get(key);
      if (running) return running;
      const variant = seedCached(request.seed);
      if (inFlight.size > 0 || now() - lastStartAt < cooldownMs || (variant && now() - (variantBuiltAt.get(request.seed) ?? Number.NEGATIVE_INFINITY) < variantCooldownMs)) {
        counts.busyRejections += 1;
        return Promise.resolve({ status: "busy" });
      }
      lastStartAt = now();
      if (variant) variantBuiltAt.set(request.seed, now());
      counts.builds += 1;
      const job = build(request)
        .then((json): WorldLayersResult => {
          cache.set(key, json);
          while (cache.size > CACHE_LIMIT) cache.delete(cache.keys().next().value as string);
          return { status: "ok", json };
        })
        .catch((error: unknown): WorldLayersResult => {
          counts.failures += 1;
          return { status: "failed", error: error instanceof Error ? error.message : String(error) };
        })
        .finally(() => inFlight.delete(key));
      inFlight.set(key, job);
      return job;
    }
  };
};

/** The process's service: its counters are appended to /metrics (http-routes.ts). */
export const worldLayersService = createWorldLayersService();
