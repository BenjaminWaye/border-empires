import type { FastifyInstance } from "fastify";
import { CURRENT_WORLDGEN_VERSION } from "@border-empires/shared";
import { worldLayersService, type WorldLayersService } from "./world-layers-service.js";

// GET /world-layers?seed=22&style=continents&version=14
// The season's map for clients that cannot run the JavaScript worldgen (the
// Godot client). Public like the other world routes: it carries only what the
// web client computes locally from the seed in INIT. Only the world this
// gateway is running is served, so the route cannot be made to build others.
const SEED_CACHE_MS = 30_000;

export const registerWorldLayersRoute = (
  app: FastifyInstance,
  deps: { currentWorldSeed: () => Promise<number | undefined> },
  service: WorldLayersService = worldLayersService
): void => {
  // The season's seed changes only at a rollover; asking the simulation on
  // every request would make each one (cache hits too) cost a season RPC.
  let seedCache: { at: number; seed: Promise<number | undefined> } | undefined;
  const currentSeed = (): Promise<number | undefined> => {
    if (!seedCache || Date.now() - seedCache.at > SEED_CACHE_MS) seedCache = { at: Date.now(), seed: deps.currentWorldSeed().catch(() => undefined) };
    return seedCache.seed;
  };
  app.get("/world-layers", async (request, reply) => {
    const query = request.query as { seed?: string; style?: string; version?: string };
    const seed = Number(query.seed);
    const worldgenVersion = Number(query.version ?? 1);
    const mapStyle = query.style === "islands" ? "islands" : query.style === "continents" || query.style === undefined ? "continents" : undefined;
    if (!Number.isSafeInteger(seed) || !mapStyle || !Number.isInteger(worldgenVersion) || worldgenVersion < 1 || worldgenVersion > CURRENT_WORLDGEN_VERSION) {
      reply.code(400);
      return { ok: false, error: "seed, style and version must name a real world" };
    }
    if ((await currentSeed()) !== seed) {
      service.noteWrongSeason();
      reply.code(404);
      return { ok: false, error: "this server is not running that world" };
    }
    const result = await service.get({ seed, mapStyle, worldgenVersion });
    if (result.status === "busy") {
      reply.code(429).header("retry-after", "10");
      return { ok: false, error: "map is being prepared, try again shortly" };
    }
    if (result.status === "failed") {
      reply.code(500);
      return { ok: false, error: result.error };
    }
    reply.header("content-type", "application/json; charset=utf-8").header("cache-control", "public, max-age=86400, immutable");
    return reply.send(result.json);
  });
};
