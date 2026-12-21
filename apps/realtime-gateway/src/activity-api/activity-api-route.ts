// GET /api/activity -- public, unauthenticated cross-player activity feed
// (alliances/breaks/truces, wars, territory momentum/swings/hotspots,
// fortification ranking, power score). See docs/agents/territory-flip-log-
// and-activity-api.md for the full data-flow writeup.
import type { FastifyInstance } from "fastify";
import type { ActivityDashboardSnapshot, LeaderboardOverallEntry } from "@border-empires/game-domain";

import type { SocialStoreSnapshot } from "../social-store/social-store.js";
import type { PlayerGrowthBaselineStore } from "../player-growth-baseline-store/player-growth-baseline-store.js";
import { buildActivityApiResponse } from "./activity-api-response.js";
import { createActivityApiCache } from "./activity-api-cache.js";
import { lastDigestDay } from "./daily-story-digest-day.js";
import type { WorldbreakerStrikeInput } from "./daily-story-worldbreaker.js";

// Public + pollable, so a short cache absorbs repeated scraping without
// hammering the sim RPC on every hit; short enough that "wars"/"momentum"
// still feel close to live.
const ACTIVITY_API_CACHE_TTL_MS = 45_000;

export type RegisterActivityApiRouteDeps = {
  getActivityDashboardSnapshot: () => Promise<ActivityDashboardSnapshot>;
  getSocialSnapshot: () => SocialStoreSnapshot;
  getPowerScore: () => Promise<LeaderboardOverallEntry[]>;
  growthBaselineStore: PlayerGrowthBaselineStore;
  observeActivityApiPayloadBytes?: (bytes: number) => void;
  /** Sovereign Siege Engine strikes logged since a time (the gateway's strike store); absent leaves them out of the story. */
  listWorldbreakerStrikesSince?: (sinceMs: number) => Promise<readonly WorldbreakerStrikeInput[]>;
  now?: () => number;
};

// The strike log is a nice-to-have for the story: a failed read must not
// take the whole activity feed (and the daily digest) down with it.
const readStrikes = async (deps: RegisterActivityApiRouteDeps, now: number): Promise<readonly WorldbreakerStrikeInput[] | undefined> => {
  if (!deps.listWorldbreakerStrikesSince) return undefined;
  try {
    return await deps.listWorldbreakerStrikesSince(lastDigestDay(now).start);
  } catch {
    return undefined;
  }
};

export const registerActivityApiRoute = (app: FastifyInstance, deps: RegisterActivityApiRouteDeps): void => {
  const cache = createActivityApiCache<Awaited<ReturnType<typeof buildActivityApiResponse>>>({
    ttlMs: ACTIVITY_API_CACHE_TTL_MS,
    ...(deps.now ? { now: deps.now } : {})
  });

  app.get("/api/activity", async (_request, reply) => {
    const cached = cache.get();
    if (cached) return cached;
    try {
      const now = deps.now ? deps.now() : Date.now();
      const [dashboard, powerScore, worldbreakerStrikes] = await Promise.all([
        deps.getActivityDashboardSnapshot(),
        deps.getPowerScore(),
        readStrikes(deps, now)
      ]);
      const response = await buildActivityApiResponse({
        dashboard,
        socialSnapshot: deps.getSocialSnapshot(),
        powerScore,
        growthBaselineStore: deps.growthBaselineStore,
        ...(worldbreakerStrikes ? { worldbreakerStrikes } : {}),
        now
      });
      cache.set(response);
      deps.observeActivityApiPayloadBytes?.(Buffer.byteLength(JSON.stringify(response), "utf8"));
      return response;
    } catch (error) {
      reply.code(503);
      return { ok: false, error: error instanceof Error ? error.message : "failed to build activity dashboard" };
    }
  });
};
