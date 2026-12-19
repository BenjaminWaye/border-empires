import type { AfcLandingPlan } from "@border-empires/shared";
import type { DomainTileState } from "@border-empires/game-domain";
import { capturedFort } from "../capture-structures/capture-structures.js";
import { withSuperTileOwnership } from "../landmark-super-tile/landmark-super-tile.js";
import { runtimeLogInfo } from "../runtime-log/runtime-log.js";
import { simulationTileKey } from "../seed-state/seed-state.js";

export type AfcLandingDemolitionContext = {
  tiles: ReadonlyMap<string, DomainTileState>;
  replaceTileState: (tileKey: string, tile: DomainTileState, commandId?: string) => void;
};

/**
 * Blows up every building but a fort that a player-placed AFC lands on (planAfcLanding's demolish
 * list), the builder's own and hostile Houses' alike (owner decision 2026-12-19). Each removal goes through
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

/**
 * Hands every hostile fort in the landing zone to the AFC's builder with its tile, as a capture does
 * (capturedFort); a landing never destroys a fort (owner decision 2026-12-19). A fort tile doesn't
 * follow the AFC's ownership through the super-tile sync, so it takes the centre's owner here, after
 * the AFC is written. Returns the keys it changed and the Houses that lost a fort.
 */
export const captureFortsForAfcLanding = (
  context: AfcLandingDemolitionContext,
  plan: Pick<AfcLandingPlan, "captureForts">,
  centreKey: string,
  builderId: string,
  now: number,
  commandId: string
): { tileKeys: string[]; ownerIds: Set<string> } => {
  const centre = context.tiles.get(centreKey);
  const tileKeys: string[] = [];
  const ownerIds = new Set<string>();
  if (!centre || centre.ownerId !== builderId) return { tileKeys, ownerIds };
  for (const entry of plan.captureForts) {
    const key = simulationTileKey(entry.x, entry.y);
    const tile = context.tiles.get(key);
    if (!tile?.fort || tile.fort.ownerId === builderId) continue;
    context.replaceTileState(key, { ...withSuperTileOwnership(tile, centre), fort: capturedFort(tile, builderId, now), sabotage: undefined }, commandId);
    tileKeys.push(key);
    if (entry.ownerId) ownerIds.add(entry.ownerId);
    if (tile.ownerId && tile.ownerId !== builderId) ownerIds.add(tile.ownerId);
  }
  if (tileKeys.length > 0) runtimeLogInfo({ event: "afc_landing_captured_forts", commandId, tileKeys }, "AFC landing captured forts");
  return { tileKeys, ownerIds };
};
