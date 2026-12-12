import type { GatewayDebugEvent } from "./http-routes.js";

// The gateway ring buffer is shared by every connected player, so attaching it
// verbatim gives the reporter's events diluted by everyone else's. Keep:
//   - the reporter's own events (payload.playerId matches), warnings/errors
//     first so routine info traffic can't push them out, then the info events
//     in the few seconds before each of those warnings (what the player was
//     doing when it went wrong), then the most recent info events, and
//   - gateway-wide warnings/errors that carry no playerId,
// with separate budgets so other players' noise can't crowd the reporter out.
//
// Warnings/errors also come from a longer-lived notable-only buffer, because
// the full buffer covers only ~30s on a busy server and players often report
// a minute or more after the problem.
export const BUG_REPORT_PLAYER_EVENT_BUDGET = 70;
export const BUG_REPORT_GLOBAL_EVENT_BUDGET = 30;
export const BUG_REPORT_LEAD_UP_WINDOW_MS = 10_000;
export const BUG_REPORT_LEAD_UP_EVENT_BUDGET = 40;

const eventPlayerId = (event: GatewayDebugEvent): string | undefined => {
  const value = event.payload.playerId;
  return typeof value === "string" ? value : undefined;
};

const isNotable = (event: GatewayDebugEvent): boolean => event.level !== "info";

const byTime = (a: GatewayDebugEvent, b: GatewayDebugEvent): number => a.at - b.at;

// The notable buffer holds the same entry objects as the full buffer, so
// identity is enough to drop the overlap.
const mergeEventBuffers = (
  events: readonly GatewayDebugEvent[],
  notableEvents: readonly GatewayDebugEvent[]
): GatewayDebugEvent[] => {
  const seen = new Set<GatewayDebugEvent>(events);
  const olderNotable = notableEvents.filter((e) => !seen.has(e));
  return olderNotable.length === 0 ? [...events] : [...olderNotable, ...events].sort(byTime);
};

const isLeadUpTo = (notable: readonly GatewayDebugEvent[]) => (event: GatewayDebugEvent): boolean =>
  notable.some((n) => event.at <= n.at && n.at - event.at <= BUG_REPORT_LEAD_UP_WINDOW_MS);

const selectReporterEvents = (events: readonly GatewayDebugEvent[], reporterPlayerId: string): GatewayDebugEvent[] => {
  const own = events.filter((e) => eventPlayerId(e) === reporterPlayerId);
  const notable = own.filter(isNotable).slice(-BUG_REPORT_PLAYER_EVENT_BUDGET);
  const info = own.filter((e) => !isNotable(e));
  let remaining = BUG_REPORT_PLAYER_EVENT_BUDGET - notable.length;
  const leadUpBudget = Math.min(remaining, BUG_REPORT_LEAD_UP_EVENT_BUDGET);
  const leadUp = leadUpBudget > 0 && notable.length > 0 ? info.filter(isLeadUpTo(notable)).slice(-leadUpBudget) : [];
  remaining -= leadUp.length;
  const taken = new Set(leadUp);
  const latest = remaining > 0 ? info.filter((e) => !taken.has(e)).slice(-remaining) : [];
  return [...notable, ...leadUp, ...latest];
};

export const selectBugReportServerEvents = (
  recentEvents: readonly GatewayDebugEvent[],
  reporterPlayerId: string,
  notableEvents: readonly GatewayDebugEvent[] = []
): GatewayDebugEvent[] => {
  const events = mergeEventBuffers(recentEvents, notableEvents);
  // Without a known reporter we can't scope: send only warnings/errors.
  if (reporterPlayerId === "unknown" || reporterPlayerId.length === 0) {
    return events.filter(isNotable).slice(-(BUG_REPORT_PLAYER_EVENT_BUDGET + BUG_REPORT_GLOBAL_EVENT_BUDGET));
  }
  const globalEvents = events
    .filter((e) => isNotable(e) && eventPlayerId(e) === undefined)
    .slice(-BUG_REPORT_GLOBAL_EVENT_BUDGET);
  return [...selectReporterEvents(events, reporterPlayerId), ...globalEvents].sort(byTime);
};
