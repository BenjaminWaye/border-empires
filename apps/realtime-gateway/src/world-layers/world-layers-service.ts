import { Worker } from "node:worker_threads";
import { resolveWorkerEntryUrl, resolveWorkerExecArgv } from "../../../simulation/src/resolve-worker-entry/resolve-worker-entry.js";
import type { WorldLayersRequest } from "./world-layers.js";

export type WorldLayersResult = { status: "ok"; json: string } | { status: "busy" } | { status: "failed"; error: string };

export type WorldLayersService = {
  get: (request: WorldLayersRequest) => Promise<WorldLayersResult>;
  counters: () => { builds: number; cacheHits: number; busyRejections: number; failures: number };
};

export type WorldLayersBuilder = (request: WorldLayersRequest) => Promise<string>;

const CACHE_LIMIT = 3;
// The route is public (the layers are a pure function of a seed the web client
// already holds), so uncached builds are rationed: one at a time, and no more
// than one start per cooldown. A season's layers are cached, so normal play
// builds once per gateway boot.
const DEFAULT_COOLDOWN_MS = 10_000;

const keyOf = (request: WorldLayersRequest): string => `${request.seed}:${request.mapStyle}:${request.worldgenVersion}`;

// One short-lived worker per build: nothing stays in memory between seasons
// except the cached JSON (about 100 KB each).
export const buildWorldLayersInWorker: WorldLayersBuilder = (request) =>
  new Promise<string>((resolve, reject) => {
    const script = resolveWorkerEntryUrl("./world-layers-worker.js", import.meta.url);
    const worker = new Worker(script, { execArgv: resolveWorkerExecArgv(script) });
    let settled = false;
    const finish = (run: () => void): void => {
      if (settled) return;
      settled = true;
      run();
      void worker.terminate();
    };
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
  options: { cooldownMs?: number; now?: () => number } = {}
): WorldLayersService => {
  const cooldownMs = options.cooldownMs ?? DEFAULT_COOLDOWN_MS;
  const now = options.now ?? Date.now;
  const cache = new Map<string, string>();
  const inFlight = new Map<string, Promise<WorldLayersResult>>();
  const counts = { builds: 0, cacheHits: 0, busyRejections: 0, failures: 0 };
  let lastStartAt = Number.NEGATIVE_INFINITY;

  return {
    counters: () => ({ ...counts }),
    get: (request) => {
      const key = keyOf(request);
      const cached = cache.get(key);
      if (cached !== undefined) {
        counts.cacheHits += 1;
        return Promise.resolve({ status: "ok", json: cached });
      }
      const running = inFlight.get(key);
      if (running) return running;
      if (inFlight.size > 0 || now() - lastStartAt < cooldownMs) {
        counts.busyRejections += 1;
        return Promise.resolve({ status: "busy" });
      }
      lastStartAt = now();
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
