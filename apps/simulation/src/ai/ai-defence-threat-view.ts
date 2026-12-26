// Main-thread half of the defence threat (ai-defence-threat.ts): which hostile
// players border an AI House, and how much manpower each has ready. Split out
// of runtime-state-export.ts, which is near the 500-line cap.
import type { DomainPlayer, DomainTileState } from "@border-empires/game-domain";
import type { FrontierCombatModifiers } from "@border-empires/shared";

import { musterStagedManpowerForPlayer } from "../runtime-muster-staged-manpower.js";
import { borderOwnerIdsForPlayer, hostileNeighboursFrom, type HostileNeighbour } from "./ai-defence-threat.js";

type HostileNeighbourExportInput = {
  tiles: ReadonlyMap<string, DomainTileState>;
  players: ReadonlyMap<string, DomainPlayer>;
  musterTilesByOwner: ReadonlyMap<string, ReadonlySet<string>>;
  attackSideModifiers?: ((attackerId: string, defenderId: string) => FrontierCombatModifiers) | undefined;
  /** Where an attack from each dock lands (DockLandingIndex). */
  landingTileKeysByOriginDockKey?: ReadonlyMap<string, readonly string[]> | undefined;
};

/** Owners of the ground this House's docks open onto. Walks the world's docks (tens), not its territory. */
const ownersAcrossDocks = (input: HostileNeighbourExportInput, playerId: string): string[] => {
  const ownerIds = new Set<string>();
  for (const [dockKey, landingKeys] of input.landingTileKeysByOriginDockKey ?? []) {
    if (input.tiles.get(dockKey)?.ownerId !== playerId) continue;
    for (const key of landingKeys) {
      const ownerId = input.tiles.get(key)?.ownerId;
      if (ownerId && ownerId !== playerId) ownerIds.add(ownerId);
    }
  }
  return [...ownerIds].sort();
};

/**
 * Available manpower is the stored pool plus staged muster. A pool not yet
 * credited with its refill (a player who hasn't acted since) reads low; the
 * recent-attack half of the rule covers a rival who strikes.
 */
export const hostileNeighboursForPlannerView = (
  input: HostileNeighbourExportInput,
  player: DomainPlayer,
  tileKeys: { hotFrontierTileKeys?: readonly string[]; territoryTileKeys: readonly string[] },
  nowMs: number = Date.now()
): HostileNeighbour[] => {
  const ownerAt = (tileKey: string): string | undefined => input.tiles.get(tileKey)?.ownerId;
  const borderOwnerIds = borderOwnerIdsForPlayer({
    world: input.tiles,
    playerId: player.id,
    nowMs,
    ...(tileKeys.hotFrontierTileKeys ? { priorityTileKeys: tileKeys.hotFrontierTileKeys } : {}),
    territoryTileKeys: tileKeys.territoryTileKeys,
    ownerAt
  });
  const shared = {
    nonHostileIds: new Set([...player.allies, ...(player.truces ?? [])]),
    availableManpowerOf: (ownerId: string): number | undefined => {
      const owner = input.players.get(ownerId);
      if (!owner || !Number.isFinite(owner.manpower)) return undefined;
      return Math.max(0, owner.manpower) + musterStagedManpowerForPlayer(ownerId, input.musterTilesByOwner.get(ownerId), input.tiles);
    }
  };
  const bordering = hostileNeighboursFrom({ borderOwnerIds, ...shared });
  const overseasOwnerIds = ownersAcrossDocks(input, player.id).filter((ownerId) => !borderOwnerIds.includes(ownerId));
  const overseas = hostileNeighboursFrom({ borderOwnerIds: overseasOwnerIds, ...shared }).map((neighbour) => ({ ...neighbour, overseas: true as const }));
  const neighbours: HostileNeighbour[] = [...bordering, ...overseas];
  // After the caps: at most twice HOSTILE_NEIGHBOUR_MAX lookups per export.
  const modifiersFor = input.attackSideModifiers;
  return modifiersFor ? neighbours.map((neighbour) => ({ ...neighbour, attackModifiers: modifiersFor(player.id, neighbour.playerId) })) : neighbours;
};
