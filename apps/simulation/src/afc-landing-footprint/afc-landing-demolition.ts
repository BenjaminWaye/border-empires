import type { AfcLandingPlan } from "@border-empires/shared";
import type { DomainTileState } from "@border-empires/game-domain";
import { runtimeLogInfo } from "../runtime-log/runtime-log.js";
import { simulationTileKey } from "../seed-state/seed-state.js";

export type AfcLandingDemolitionContext = {
  tiles: ReadonlyMap<string, DomainTileState>;
  replaceTileState: (tileKey: string, tile: DomainTileState, commandId?: string) => void;
};

/**
 * Blows up every building a player-placed AFC lands on (planAfcLanding's demolish list), the
 * builder's own and hostile Houses' alike (owner decision 2026-12-19). Each removal goes through
 * replaceTileState, the same write a finished REMOVE_STRUCTURE makes, so upkeep, slots, vision and
 * reach follow. Returns the keys it changed and the Houses that lost a building.
 */
export const demolishForAfcLanding = (
  context: AfcLandingDemolitionContext,
  plan: Pick<AfcLandingPlan, "demolish">,
  commandId: string
): { tileKeys: string[]; ownerIds: Set<string> } => {
  const tileKeys: string[] = [];
  const ownerIds = new Set<string>();
  const demolished: AfcLandingPlan["demolish"] = [];
  for (const entry of plan.demolish) {
    const key = simulationTileKey(entry.x, entry.y);
    const tile = context.tiles.get(key);
    if (!tile?.[entry.kind]) continue;
    // A siphon stamp drains the building's output; with the building gone it goes too, as on capture.
    context.replaceTileState(key, { ...tile, [entry.kind]: undefined, sabotage: undefined }, commandId);
    if (!tileKeys.includes(key)) tileKeys.push(key);
    if (entry.ownerId) ownerIds.add(entry.ownerId);
    demolished.push(entry);
  }
  if (demolished.length > 0) runtimeLogInfo({ event: "afc_landing_demolished", commandId, demolished }, "AFC landing demolished buildings");
  return { tileKeys, ownerIds };
};
