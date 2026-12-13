// The gateway's in-memory debug event log, shared by /debug and admin bundles,
// command diagnostics and player bug reports.
//
// `all` keeps every recent event but only the last RECENT_GATEWAY_EVENT_LIMIT.
// On a busy server that is about 30 seconds (tile deltas for every player
// share it), so a warning is usually gone by the time a player has typed a
// bug report. Two longer-lived rings keep what a report needs:
//   - `notable`: warnings and errors only;
//   - `leadUp`: when a warning/error about a player is recorded, that player's
//     info events from the GATEWAY_EVENT_LEAD_UP_WINDOW_MS before it, so a
//     report filed minutes later still shows what led up to the warning.
// All three are fixed-size rings: dropping the oldest entry is the normal
// steady state, not a guard firing, so there is no eviction counter. The
// rings share entry objects, so readers can de-duplicate by identity.

export type RecentGatewayEvent = {
  at: number;
  level: "info" | "warn" | "error";
  event: string;
  payload: Record<string, unknown>;
};

export const RECENT_GATEWAY_EVENT_LIMIT = 250;
export const RECENT_NOTABLE_GATEWAY_EVENT_LIMIT = 300;
export const RECENT_LEAD_UP_GATEWAY_EVENT_LIMIT = 300;
export const GATEWAY_EVENT_LEAD_UP_WINDOW_MS = 10_000;
/** Most lead-up events captured for one warning, so a warning storm can't flush the ring at once. */
export const GATEWAY_EVENT_LEAD_UP_PER_WARNING_MAX = 20;

export type RecentGatewayEventLog = {
  /** Every recent event, oldest first. Mutated in place; callers keep the reference. */
  all: RecentGatewayEvent[];
  /** Recent warn/error events, oldest first, kept longer than `all`. Mutated in place. */
  notable: RecentGatewayEvent[];
  /** Info events captured from just before a player's warnings, oldest first. Mutated in place. */
  leadUp: RecentGatewayEvent[];
  record: (entry: RecentGatewayEvent) => void;
  /** How many events named `event` in `all` were recorded at or after `sinceAt`. */
  countSince: (event: string, sinceAt: number) => number;
};

export type RecentGatewayEventLogLimits = { all?: number; notable?: number; leadUp?: number };

const trimToLimit = (events: RecentGatewayEvent[], limit: number): void => {
  if (events.length > limit) events.splice(0, events.length - limit);
};

const playerIdOf = (entry: RecentGatewayEvent): string | undefined =>
  typeof entry.payload.playerId === "string" ? entry.payload.playerId : undefined;

export const createRecentGatewayEventLog = (limits: RecentGatewayEventLogLimits = {}): RecentGatewayEventLog => {
  const allLimit = limits.all ?? RECENT_GATEWAY_EVENT_LIMIT;
  const notableLimit = limits.notable ?? RECENT_NOTABLE_GATEWAY_EVENT_LIMIT;
  const leadUpLimit = limits.leadUp ?? RECENT_LEAD_UP_GATEWAY_EVENT_LIMIT;
  const all: RecentGatewayEvent[] = [];
  const notable: RecentGatewayEvent[] = [];
  const leadUp: RecentGatewayEvent[] = [];
  // Entries already in `leadUp`, so back-to-back warnings don't copy them twice.
  const captured = new WeakSet<RecentGatewayEvent>();

  // Walks `all` backwards from the warning, so the cost is bounded by the
  // window's events (and by `all` itself), not by the ring's whole history.
  const captureLeadUp = (warning: RecentGatewayEvent, playerId: string): void => {
    const cutoff = warning.at - GATEWAY_EVENT_LEAD_UP_WINDOW_MS;
    const picked: RecentGatewayEvent[] = [];
    for (let i = all.length - 1; i >= 0 && picked.length < GATEWAY_EVENT_LEAD_UP_PER_WARNING_MAX; i -= 1) {
      const candidate = all[i]!;
      if (candidate.at < cutoff) break;
      if (candidate.level === "info" && !captured.has(candidate) && playerIdOf(candidate) === playerId) picked.push(candidate);
    }
    for (let i = picked.length - 1; i >= 0; i -= 1) {
      captured.add(picked[i]!);
      leadUp.push(picked[i]!);
    }
    trimToLimit(leadUp, leadUpLimit);
  };

  return {
    all,
    notable,
    leadUp,
    record: (entry) => {
      if (entry.level !== "info") {
        const playerId = playerIdOf(entry);
        if (playerId !== undefined) captureLeadUp(entry, playerId);
        notable.push(entry);
        trimToLimit(notable, notableLimit);
      }
      all.push(entry);
      trimToLimit(all, allLimit);
    },
    countSince: (event, sinceAt) => all.filter((e) => e.event === event && e.at >= sinceAt).length
  };
};
