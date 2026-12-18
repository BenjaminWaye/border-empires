import { clearForestOnTownOrDockTile } from "@border-empires/shared";
import type { DomainTileState } from "@border-empires/game-domain";
import type { SimulationEvent } from "@border-empires/sim-protocol";
import type { SimulationTileWireDelta } from "./runtime-types.js";

// A relocated Refuge settlement becomes a town on a tile that had none, so its
// forest (if any) is cleared the same way worldgen towns are (see
// clearForestOnTownOrDockTile) -- keeping the sim in step with the client,
// which clears forest under any town tile it merges.
export const buildRelocatedSettlementTile = (target: DomainTileState, namePrefix: string, population: number): DomainTileState => {
  const relocated: DomainTileState = {
    ...target,
    ownershipState: "SETTLED",
    town: {
      name: `${namePrefix} ${target.x},${target.y}`,
      type: "FARMING",
      populationTier: "SETTLEMENT",
      population
    }
  };
  clearForestOnTownOrDockTile(relocated);
  return relocated;
};

// Where a Refuge settlement goes: the oldest remaining owned land tile with no town yet.
export const firstTownlessOwnedLandKey = (
  tiles: ReadonlyMap<string, DomainTileState>,
  territoryTileKeys: Iterable<string>,
  playerId: string
): string | undefined => {
  for (const tileKey of territoryTileKeys) {
    const tile = tiles.get(tileKey);
    if (tile && tile.terrain === "LAND" && tile.ownerId === playerId && !tile.town) return tileKey;
  }
  return undefined;
};

export type PlaceSettlementOnOwnedLandContext = {
  tiles: ReadonlyMap<string, DomainTileState>;
  territoryTileKeys: (playerId: string) => Iterable<string>;
  replaceTileState: (tileKey: string, tile: DomainTileState, commandId: string) => void;
  tileDeltaFromState: (tile: DomainTileState) => SimulationTileWireDelta;
  emitEvent: (event: SimulationEvent) => void;
};

/** Turns the player's first townless owned land tile into a settlement; false when there is none. */
export const placeSettlementOnOwnedLand = (
  context: PlaceSettlementOnOwnedLandContext,
  playerId: string,
  commandId: string,
  population: number,
  namePrefix: string
): boolean => {
  const targetKey = firstTownlessOwnedLandKey(context.tiles, context.territoryTileKeys(playerId), playerId);
  const target = targetKey ? context.tiles.get(targetKey) : undefined;
  if (!targetKey || !target) return false;
  const relocated = buildRelocatedSettlementTile(target, namePrefix, population);
  context.replaceTileState(targetKey, relocated, commandId);
  context.emitEvent({ eventType: "TILE_DELTA_BATCH", commandId, playerId, tileDeltas: [context.tileDeltaFromState(relocated)] });
  return true;
};

export type RelocateSettlementContext = Omit<PlaceSettlementOnOwnedLandContext, "territoryTileKeys"> & {
  summaryForPlayer: (playerId: string) => { readonly territoryTileKeys: ReadonlySet<string> };
};

/** Re-places a player's lost Settlement as a "Refuge" on their own land; false when they hold no land (respawnIfEliminated handles that). */
export const relocateSettlementForPlayer = (context: RelocateSettlementContext, playerId: string, commandId: string, population: number): boolean => {
  if (context.summaryForPlayer(playerId).territoryTileKeys.size === 0) return false;
  return placeSettlementOnOwnedLand(
    { ...context, territoryTileKeys: (id) => context.summaryForPlayer(id).territoryTileKeys },
    playerId,
    commandId,
    population,
    "Refuge"
  );
};
