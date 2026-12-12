// The gateway's in-memory debug event log, shared by /debug and admin bundles,
// command diagnostics and player bug reports.
//
// `all` keeps every recent event but only the last RECENT_GATEWAY_EVENT_LIMIT.
// On a busy server that is about 30 seconds (tile deltas for every player
// share it), so a warning is usually gone by the time a player has typed a
// bug report. `notable` keeps warnings and errors only, for longer, so the
// report still carries them. Both are fixed-size rings: dropping the oldest
// entry is the normal steady state, not a guard firing, so there is no
// eviction counter.

export type RecentGatewayEvent = {
  at: number;
  level: "info" | "warn" | "error";
  event: string;
  payload: Record<string, unknown>;
};

export const RECENT_GATEWAY_EVENT_LIMIT = 250;
export const RECENT_NOTABLE_GATEWAY_EVENT_LIMIT = 300;

export type RecentGatewayEventLog = {
  /** Every recent event, oldest first. Mutated in place; callers keep the reference. */
  all: RecentGatewayEvent[];
  /** Recent warn/error events, oldest first, kept longer than `all`. Mutated in place. */
  notable: RecentGatewayEvent[];
  record: (entry: RecentGatewayEvent) => void;
  /** How many events named `event` in `all` were recorded at or after `sinceAt`. */
  countSince: (event: string, sinceAt: number) => number;
};

const trimToLimit = (events: RecentGatewayEvent[], limit: number): void => {
  if (events.length > limit) events.splice(0, events.length - limit);
};

export const createRecentGatewayEventLog = (
  limits: { all?: number; notable?: number } = {}
): RecentGatewayEventLog => {
  const allLimit = limits.all ?? RECENT_GATEWAY_EVENT_LIMIT;
  const notableLimit = limits.notable ?? RECENT_NOTABLE_GATEWAY_EVENT_LIMIT;
  const all: RecentGatewayEvent[] = [];
  const notable: RecentGatewayEvent[] = [];
  return {
    all,
    notable,
    record: (entry) => {
      all.push(entry);
      trimToLimit(all, allLimit);
      if (entry.level !== "info") {
        notable.push(entry);
        trimToLimit(notable, notableLimit);
      }
    },
    countSince: (event, sinceAt) => all.filter((e) => e.event === event && e.at >= sinceAt).length
  };
};
