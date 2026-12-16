import type { GatewayDebugEvent } from "./http-routes.js";
import { GATEWAY_EVENT_LEAD_UP_WINDOW_MS } from "../gateway-app/recent-gateway-events.js";

// The gateway ring buffer is shared by every connected player, so attaching it
// verbatim gives the reporter's events diluted by everyone else's. Keep:
//   - the reporter's own events (payload.playerId matches), warnings/errors
//     first so routine info traffic can't push them out, then the info events
//     in the few seconds before each of those warnings or of a gateway-wide
//     one (what the player was doing when it went wrong), then the most
//     recent info events, and
//   - gateway-wide warnings/errors that carry no playerId,
// with separate budgets so other players' noise can't crowd the reporter out.
//
// Warnings/errors and their lead-up also come from longer-lived rings (see
// recent-gateway-events.ts), because the full buffer covers only ~30s on a
// busy server and players often report a minute or more after the problem.
export const BUG_REPORT_PLAYER_EVENT_BUDGET = 70;
export const BUG_REPORT_GLOBAL_EVENT_BUDGET = 30;
export const BUG_REPORT_LEAD_UP_WINDOW_MS = GATEWAY_EVENT_LEAD_UP_WINDOW_MS;
export const BUG_REPORT_LEAD_UP_EVENT_BUDGET = 40;

const eventPlayerId = (event: GatewayDebugEvent): string | undefined => {
  const value = event.payload.playerId;
  return typeof value === "string" ? value : undefined;
};

const isNotable = (event: GatewayDebugEvent): boolean => event.level !== "info";

const byTime = (a: GatewayDebugEvent, b: GatewayDebugEvent): number => a.at - b.at;

// The retained rings hold the same entry objects as the full buffer (and each
// other), so identity is enough to drop the overlap.
const mergeEventBuffers = (
  events: readonly GatewayDebugEvent[],
  retainedEvents: readonly GatewayDebugEvent[]
): GatewayDebugEvent[] => {
  const seen = new Set<GatewayDebugEvent>(events);
  const older = retainedEvents.filter((e) => {
    if (seen.has(e)) return false;
    seen.add(e);
    return true;
  });
  return older.length === 0 ? [...events] : [...older, ...events].sort(byTime);
};

const isLeadUpTo = (notable: readonly GatewayDebugEvent[]) => (event: GatewayDebugEvent): boolean =>
  notable.some((n) => event.at <= n.at && n.at - event.at <= BUG_REPORT_LEAD_UP_WINDOW_MS);

const selectReporterEvents = (
  events: readonly GatewayDebugEvent[],
  reporterPlayerId: string,
  globalNotable: readonly GatewayDebugEvent[]
): GatewayDebugEvent[] => {
  const own = events.filter((e) => eventPlayerId(e) === reporterPlayerId);
  const notable = own.filter(isNotable).slice(-BUG_REPORT_PLAYER_EVENT_BUDGET);
  const info = own.filter((e) => !isNotable(e));
  let remaining = BUG_REPORT_PLAYER_EVENT_BUDGET - notable.length;
  const leadUpBudget = Math.min(remaining, BUG_REPORT_LEAD_UP_EVENT_BUDGET);
  // Gateway-wide warnings (sim ping failed, command rejected while the sim is
  // down) carry no playerId but are often what the reporter ran into.
  const anchors = [...notable, ...globalNotable];
  const leadUp = leadUpBudget > 0 && anchors.length > 0 ? info.filter(isLeadUpTo(anchors)).slice(-leadUpBudget) : [];
  remaining -= leadUp.length;
  const taken = new Set(leadUp);
  const latest = remaining > 0 ? info.filter((e) => !taken.has(e)).slice(-remaining) : [];
  return [...notable, ...leadUp, ...latest];
};

export const selectBugReportServerEvents = (
  recentEvents: readonly GatewayDebugEvent[],
  reporterPlayerId: string,
  retainedEvents: readonly GatewayDebugEvent[] = []
): GatewayDebugEvent[] => {
  const events = mergeEventBuffers(recentEvents, retainedEvents);
  // Without a known reporter we can't scope: send only warnings/errors.
  if (reporterPlayerId === "unknown" || reporterPlayerId.length === 0) {
    return events.filter(isNotable).slice(-(BUG_REPORT_PLAYER_EVENT_BUDGET + BUG_REPORT_GLOBAL_EVENT_BUDGET));
  }
  const globalEvents = events
    .filter((e) => isNotable(e) && eventPlayerId(e) === undefined)
    .slice(-BUG_REPORT_GLOBAL_EVENT_BUDGET);
  return [...selectReporterEvents(events, reporterPlayerId, globalEvents), ...globalEvents].sort(byTime);
};
