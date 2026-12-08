/** The fields the allied-flag supply rule reads from a tile. */
export type AlliedFlagSupplyTileView = {
  ownerId?: string | undefined;
  muster?: { ownerId: string } | undefined;
};

/**
 * A player's own muster flag standing on someone else's land supplies that
 * player's adjacent frontier, the same way their settled land does. Flags
 * only stay on another player's land while it is connected allied ground
 * (SET_MUSTER checks it, the muster sweep and the alliance-break sweep clear
 * the rest), so the flag's presence stands for "allied ground I hold".
 */
export const isAlliedFlagSupply = (tile: AlliedFlagSupplyTileView, playerId: string): boolean =>
  tile.ownerId !== undefined && tile.ownerId !== playerId && tile.muster?.ownerId === playerId;

/**
 * Whether `tile` is an ally's land carrying `actor`'s own muster flag, which
 * may launch the actor's attacks and claims (owner decision 2026-12-08:
 * flags on allied ground exist to fight at the edge of the ally's territory).
 */
export const isAlliedFlagLaunchOrigin = (
  tile: AlliedFlagSupplyTileView & { terrain?: string | undefined },
  actor: { id: string; allies: ReadonlySet<string> }
): boolean =>
  tile.terrain === "LAND" && isAlliedFlagSupply(tile, actor.id) && actor.allies.has(tile.ownerId ?? "");
