// The "Attack Connected Region (N)" row, split out of client-tile-action-logic.ts (over the line cap). Its detail
// is the region's lowest win chance from the shared odds (client-attack-odds.ts), so the row never reads as the
// tapped tile's odds when a defended tile in the region is far weaker (2026-11-28 playtest: tile 100%, dock 37%).
import { watchAttackOdds, watchedOddsBase, weakestAttackOdds, weakestOddsText } from "../client-attack-odds/client-attack-odds.js";
import { isAttackEffortEligibleTarget } from "../client-attack-commit/client-attack-commit.js";
import { hasOwnAttackEnRoute } from "../client-attack-en-route-gate/client-attack-en-route-gate.js";
import type { ClientState } from "../client-state/client-state.js";
import type { Tile, TileActionDef } from "../client-types.js";
import { tileActionAvailability } from "./client-tile-action-availability.js";

const REGION_DETAIL = "Queue attacks across this visible connected enemy region from the edge inward.";

export const regionAttackAction = (
  state: ClientState,
  tile: Tile,
  regionKeys: readonly string[],
  availability: { enabled: boolean; reason: string; cost: string | undefined },
  deps: { keyFor: (x: number, y: number) => string; pickOriginForTarget: (x: number, y: number) => Tile | undefined }
): TileActionDef => {
  const anchorKey = deps.keyFor(tile.x, tile.y);
  // Registered once per region (the menu re-renders every tick), so the keepalive can fetch each target's odds.
  if (!watchedOddsBase(anchorKey)) watchAttackOdds(anchorKey, regionKeys);
  const targets = regionKeys.map((key) => state.tiles.get(key)).filter((t): t is Tile => t !== undefined);
  const odds = weakestOddsText(weakestAttackOdds(state, targets, () => undefined, deps, watchedOddsBase(anchorKey)));
  return {
    id: "attack_connected_region",
    label: `Attack Connected Region (${regionKeys.length})`,
    detail: odds ? `${odds}. ${REGION_DETAIL}` : REGION_DETAIL,
    // An effort-eligible tile always opens the Launch Attack sheet, whose This tile / All N connected switch
    // does this row's job; other tiles attack on the first tap, so the row stays their way to the region.
    // Only while Launch Attack can open that sheet: with it greyed (shielded, no origin) or replaced by
    // "Attack En Route" (an attack already heading here), this row is the only way to the rest of the region.
    ...(availability.enabled && isAttackEffortEligibleTarget(tile) && !hasOwnAttackEnRoute(state, tile.x, tile.y) ? { inAttackSheet: true as const } : {}),
    ...tileActionAvailability(availability.enabled, availability.reason, availability.cost)
  };
};
