import { houseActivityFor, type HouseActivity } from "@border-empires/shared";

// The "active recently" dot on each House card. Based on the player funnel's lastSeenAt (bumped when a session
// opens and on each session flush) or a live socket, reported only as "today" / "week" (houseActivityFor) so a
// card never shows exact online times. AI Houses are not listed: the client shows them as active today, since they
// always play, so the dot does not single them out.

export type LastSeenRow = { playerId: string; lastSeenAt: number };

/** How long one read of the funnel's rows is reused (the dot is day-coarse; the read is a full table scan). */
export const HOUSE_ACTIVITY_CACHE_MS = 60_000;

export type HouseActivitySourceDeps = {
  /** Every funnel row (human accounts only); absent in deployments without the funnel store. */
  lastSeen?: (() => Promise<ReadonlyArray<LastSeenRow>>) | undefined;
  hasLiveSocket: (playerId: string) => boolean;
  /** Only Houses in this contest are reported. */
  isContestHouse: (playerId: string) => boolean;
  isAiPlayer: (playerId: string) => boolean;
  now: () => number;
  onReadFailed?: (error: unknown) => void;
};

export const createHouseActivitySource = (deps: HouseActivitySourceDeps): ((viewerId: string) => Promise<Record<string, HouseActivity>>) => {
  // One cached array, replaced whole: bounded by the funnel's rows.
  let cached: { rows: Promise<ReadonlyArray<LastSeenRow>>; expiresAt: number } | undefined;
  const rows = (): Promise<ReadonlyArray<LastSeenRow>> => {
    const now = deps.now();
    if (cached && cached.expiresAt > now) return cached.rows;
    const read = (deps.lastSeen?.() ?? Promise.resolve([])).catch((error: unknown) => {
      deps.onReadFailed?.(error);
      return [] as LastSeenRow[];
    });
    cached = { rows: read, expiresAt: now + HOUSE_ACTIVITY_CACHE_MS };
    return read;
  };
  return async (viewerId) => {
    const now = deps.now();
    const activity: Record<string, HouseActivity> = {};
    for (const row of await rows()) {
      if (row.playerId === viewerId || deps.isAiPlayer(row.playerId) || !deps.isContestHouse(row.playerId)) continue;
      const bucket = houseActivityFor(deps.hasLiveSocket(row.playerId) ? now : row.lastSeenAt, now);
      if (bucket) activity[row.playerId] = bucket;
    }
    return activity;
  };
};
