import { WORLD_HEIGHT, WORLD_WIDTH, wrapX, wrapY, type AfcLandingPlan } from "@border-empires/shared";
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
 * Brings every fort tile of the landing zone onto the AFC: a landing never destroys a fort (owner
 * decision 2026-12-19). A fort tile doesn't follow the AFC's ownership through the super-tile sync,
 * so after the AFC is written each one takes the centre's owner and ownership state here. A hostile
 * fort changes hands as on capture (capturedFort); the builder's own fort is kept as it is, and its
 * tile is settled with the AFC even if it was frontier, unclaimed or held by a rival. Returns the
 * keys it changed and the Houses that lost a fort or its tile.
 */
export const captureFortsForAfcLanding = (
  context: AfcLandingDemolitionContext,
  centreKey: string,
  builderId: string,
  now: number,
  commandId: string
): { tileKeys: string[]; ownerIds: Set<string> } => {
  const centre = context.tiles.get(centreKey);
  const tileKeys: string[] = [];
  const ownerIds = new Set<string>();
  if (!centre || centre.ownerId !== builderId) return { tileKeys, ownerIds };
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    const key = simulationTileKey(wrapX(centre.x + dx, WORLD_WIDTH), wrapY(centre.y + dy, WORLD_HEIGHT));
    const tile = context.tiles.get(key);
    if (!tile?.fort || tile.terrain !== "LAND") continue;
    const ownFort = tile.fort.ownerId === builderId;
    const inStep = tile.ownerId === builderId && tile.ownershipState === centre.ownershipState;
    if (ownFort && inStep) continue;
    const owned = key === centreKey ? tile : withSuperTileOwnership(tile, centre);
    context.replaceTileState(key, { ...owned, ...(ownFort ? {} : { fort: capturedFort(tile, builderId, now), sabotage: undefined }) }, commandId);
    tileKeys.push(key);
    if (!ownFort) ownerIds.add(tile.fort.ownerId);
    if (tile.ownerId && tile.ownerId !== builderId) ownerIds.add(tile.ownerId);
  }
  if (tileKeys.length > 0) runtimeLogInfo({ event: "afc_landing_fort_tiles", commandId, tileKeys }, "AFC landing brought fort tiles onto the AFC");
  return { tileKeys, ownerIds };
};
