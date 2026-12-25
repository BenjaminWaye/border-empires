import { rallyApiOrigin } from "../client-rally-links/client-rally-links.js";
import type { FeedEntry } from "../client-types.js";

export type SovereignSiegeEngineStrikeHistoryRecord = {
  strikeId: string;
  occurredAt: number;
  casterName: string;
  targetX: number;
  targetY: number;
  townName: string;
  populationTier: string;
  populationLost: number;
  targetOwnerName: string;
  /** Absent on strikes logged before it was recorded. */
  townDestroyed?: boolean;
};

// Matches SOVEREIGN_SIEGE_ENGINE_STRIKE_HISTORY_WINDOW_MS in the gateway's
// sovereign-siege-engine-strike-store.ts. Live-received strikes are pushed straight
// into state.sovereignSiegeEngineStrikeAnnouncements (client-sovereign-siege-engine-strike-network.ts)
// and never expired locally, so a client connected for longer than this
// window without a reconnect would otherwise keep showing strikes older than
// "last 12h" — filter by age at render time (client-hud.ts) instead of
// relying only on the server-side history fetch to keep the list bounded.
export const SOVEREIGN_SIEGE_ENGINE_STRIKE_HISTORY_WINDOW_MS = 12 * 60 * 60_000;

// Backfills up to the last 12h of Sovereign Siege Engine strikes for a client that
// connects/reconnects after missing the live broadcast (gateway-app.ts's
// __broadcast__ PLAYER_MESSAGE fan-out). Public/unauthenticated — see
// sovereign-siege-engine-strike-routes.ts.
export const fetchSovereignSiegeEngineStrikeHistory = async (wsUrl: string): Promise<SovereignSiegeEngineStrikeHistoryRecord[]> => {
  try {
    const response = await fetch(`${rallyApiOrigin(wsUrl)}/world-events/sovereign-siege-engine-strikes`);
    if (!response.ok) return [];
    const body = (await response.json()) as { ok?: boolean; strikes?: SovereignSiegeEngineStrikeHistoryRecord[] };
    return body.ok && Array.isArray(body.strikes) ? body.strikes : [];
  } catch {
    return [];
  }
};

// A Worldbreaker Shot can land on empty ground (no town, no people lost):
// say where it struck rather than naming an owner and a "city" that weren't there.
export const strikeRecordText = (record: SovereignSiegeEngineStrikeHistoryRecord): string =>
  !record.townName && record.populationLost <= 0
    ? `${record.casterName} fired a Worldbreaker Shot at (${record.targetX}, ${record.targetY}).`
    : `${record.casterName} ${record.townDestroyed ? "wiped" : "struck"} ${record.targetOwnerName}'s ${record.townName || "city"} ${record.townDestroyed ? "off the map " : ""}with the Worldbreaker Shot — ${Math.round(record.populationLost).toLocaleString()} lives lost.`;

// Renders a persisted strike record as an Activity Feed card, reusing the
// existing feedHtml() renderer for the "World Events" history section
// (client-hud.ts) instead of building bespoke history UI.
export const sovereignSiegeEngineStrikeRecordToFeedEntry = (record: SovereignSiegeEngineStrikeHistoryRecord): FeedEntry => ({
  text: strikeRecordText(record),
  type: "combat",
  severity: "error",
  at: record.occurredAt,
  focusX: record.targetX,
  focusY: record.targetY,
  actionLabel: "Center"
});
