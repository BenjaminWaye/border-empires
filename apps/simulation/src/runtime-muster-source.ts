import { flagSavesForStrike, WORLD_HEIGHT, WORLD_WIDTH } from "@border-empires/shared";
import type { DomainTileState } from "@border-empires/game-domain";
import type { CombatLockTileReader } from "./combat-lock-index/combat-lock-index.js";
import { besiegingLockAt, MUSTER_FUNDING_RANGE } from "./muster-siege-guard/muster-siege-guard.js";

/** State {@link resolveMusterSource} reads to find an eligible muster tile. */
export type RuntimeMusterSourceContext = {
  tiles: ReadonlyMap<string, DomainTileState>;
  musterTilesByOwner: ReadonlyMap<string, ReadonlySet<string>>;
  musterReservedByKey: ReadonlyMap<string, number>;
  /** Live combat locks; a flag whose tile an enemy is attacking is under siege and can't fund. */
  locksByTile?: CombatLockTileReader;
};

/**
 * Find a tile owned by `actorId` with at least `requiredMuster` available
 * manpower, preferring (in order): the origin tile itself, `preferredKey`
 * (already distance-verified by the advance-system BFS), then the nearest
 * eligible muster tile within Chebyshev distance 10 (world-wrapped).
 * A flag saving for its own march (flagSavesForStrike) comes last, even on the
 * origin tile, unless it is `preferredKey`: that is the march itself firing.
 * A flag under siege (its tile is the target of an enemy fight) never funds:
 * its troops are pinned until that fight resolves.
 */
export function resolveMusterSource(
  actorId: string,
  originKey: string,
  requiredMuster: number,
  preferredKey: string | undefined,
  context: RuntimeMusterSourceContext
): { sourceKey: string; available: number } | undefined {
  const { tiles, musterTilesByOwner, musterReservedByKey, locksByTile } = context;
  const origin = tiles.get(originKey);
  if (!origin) return undefined;
  const besieged = (tileKey: string): boolean => locksByTile !== undefined && besiegingLockAt(locksByTile, tileKey, actorId) !== undefined;

  // Fast path: origin tile's own muster suffices.
  const originSaves = originKey !== preferredKey && flagSavesForStrike(origin.muster);
  if (!originSaves && origin.muster?.ownerId === actorId && !besieged(originKey)) {
    const reserved = musterReservedByKey.get(originKey) ?? 0;
    const available = origin.muster.amount - reserved;
    if (available >= requiredMuster) return { sourceKey: originKey, available };
  }

  // Advance-system preferred key: skip distance check since the BFS
  // already verified connectivity through owned territory.
  if (preferredKey && preferredKey !== originKey) {
    const preferred = tiles.get(preferredKey);
    if (preferred?.muster?.ownerId === actorId && !besieged(preferredKey)) {
      const reserved = musterReservedByKey.get(preferredKey) ?? 0;
      const available = preferred.muster.amount - reserved;
      if (available >= requiredMuster) return { sourceKey: preferredKey, available };
    }
  }

  const musterKeys = musterTilesByOwner.get(actorId);
  if (!musterKeys) return undefined;

  let bestKey: string | undefined;
  let bestDist = Infinity;
  let bestSaves = true;

  for (const tileKey of musterKeys) {
    if (tileKey === originKey && !originSaves) continue; // already checked above
    if (tileKey === preferredKey) continue; // already checked above
    const tile = tiles.get(tileKey);
    if (!tile?.muster || tile.muster.ownerId !== actorId) continue;
    if (besieged(tileKey)) continue;
    const reserved = musterReservedByKey.get(tileKey) ?? 0;
    const available = tile.muster.amount - reserved;
    if (available < requiredMuster) continue;

    // Chebyshev distance with world wrapping.
    const dx = Math.min(Math.abs(tile.x - origin.x), WORLD_WIDTH - Math.abs(tile.x - origin.x));
    const dy = Math.min(Math.abs(tile.y - origin.y), WORLD_HEIGHT - Math.abs(tile.y - origin.y));
    const dist = Math.max(dx, dy);
    const saves = flagSavesForStrike(tile.muster);
    if (dist <= MUSTER_FUNDING_RANGE && (saves === bestSaves ? dist < bestDist : bestSaves)) {
      bestDist = dist;
      bestSaves = saves;
      bestKey = tileKey;
    }
  }

  if (!bestKey) return undefined;
  const tile = tiles.get(bestKey)!;
  const reserved = musterReservedByKey.get(bestKey) ?? 0;
  return { sourceKey: bestKey, available: tile.muster!.amount - reserved };
}
