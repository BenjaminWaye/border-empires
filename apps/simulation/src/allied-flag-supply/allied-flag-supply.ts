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

type AllianceView = { allies: ReadonlySet<string>; truces?: ReadonlySet<string> | undefined };

/**
 * Whose land a failed attack launched from `origin` hands to the defender:
 * the attacker's own tile, or, under the attacker's flag, the ally hosting it
 * (owner decision 2026-12-09: the host gambles its ground on an attack on a
 * common enemy). Undefined when the tile is no longer at stake (it changed
 * hands, or the flag went, mid-fight).
 */
export const launchTileStakeHolder = (
  origin: (AlliedFlagSupplyTileView & { terrain?: string | undefined }) | undefined,
  attackerId: string,
  players: ReadonlyMap<string, AllianceView>
): string | undefined => {
  if (!origin?.ownerId || origin.terrain !== "LAND") return undefined;
  if (origin.ownerId === attackerId) return attackerId;
  return isAlliedFlagSupply(origin, attackerId) && players.get(attackerId)?.allies.has(origin.ownerId) ? origin.ownerId : undefined;
};

/**
 * True when an attack from a flag on `hostId`'s land would hit one of the
 * host's own allies or truce partners (owner decision 2026-12-09): a House's
 * ground can't be used against its friends, so whoever is attacked from it
 * can always strike back at it.
 */
export const isBlockedByHostTreaty = (hostId: string, targetOwnerId: string | undefined, players: ReadonlyMap<string, AllianceView>): boolean => {
  const host = players.get(hostId);
  return Boolean(host && targetOwnerId && targetOwnerId !== hostId && (host.allies.has(targetOwnerId) || (host.truces?.has(targetOwnerId) ?? false)));
};
