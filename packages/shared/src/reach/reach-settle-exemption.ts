/**
 * Tiles a player may garrison (SETTLE) even when they sit outside the
 * player's reach: only tiles that produce their own reach once garrisoned
 * (owner rule 2026-12-12: "only towns, docks and AFCs -- anything that
 * produces its own reach -- can be garrisoned outside of reach"). Requiring
 * pre-existing reach for these would be circular:
 *  - towns and AFCs (TOWN_REACH_RADIUS), docks (DOCK_REACH_RADIUS);
 *  - relics (DOCK_REACH_RADIUS, owner rule 2026-12-15: a garrisoned relic
 *    makes reach like a dock, so it can be garrisoned outside reach);
 *  - a Relay Beacon (OUTPOST_REACH_RADIUS) whose tile is FRONTIER.
 * Every other captured building (fort, observatory, Hydrogarden or other
 * economic structure) needs reach like plain land; capturedTileWillAutoSettle
 * in the simulation only auto-garrisons those inside reach.
 */
export type SettleReachExemptionTile = {
  town?: unknown;
  dockId?: unknown;
  afc?: unknown;
  naturalWonder?: unknown;
  economicStructure?: { type?: string } | undefined;
};

export const settleIgnoresReach = (tile: SettleReachExemptionTile): boolean =>
  Boolean(tile.town || tile.dockId || tile.afc || tile.naturalWonder || tile.economicStructure?.type === "RELAY_BEACON");
