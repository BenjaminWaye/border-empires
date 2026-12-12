import { targetOutpostMult, type OutpostPosition, type OutpostVariant } from "@border-empires/shared";

type SiegeCoverageTile = {
  x: number;
  y: number;
  siegeBattery?: { ownerId?: string | undefined; status?: string | undefined; variant?: string | undefined } | null | undefined;
};

const outpostVariant = (variant: string | undefined): OutpostVariant =>
  variant === "SIEGE_TOWER" || variant === "DREAD_TOWER" ? variant : "SIEGE_BATTERY";

/**
 * Positions and tiers of the player's own siege engines whose attack aura
 * already covers (or soon will cover) the ground around them: active ones and
 * ones still under construction. A battery being removed doesn't count.
 *
 * Overlapping auras don't stack -- `targetOutpostMult` takes the best one --
 * so a new engine adds attack only on ground no own engine of its tier or
 * better covers. A record with no variant is a base Siege Battery, as in combat.
 */
export const ownSiegeAuraPositions = (
  playerId: string,
  ownedTiles: readonly SiegeCoverageTile[]
): OutpostPosition[] => {
  const positions: OutpostPosition[] = [];
  for (const tile of ownedTiles) {
    const siege = tile.siegeBattery;
    if (!siege || siege.ownerId !== playerId) continue;
    if (siege.status !== "active" && siege.status !== "under_construction") continue;
    positions.push({ x: tile.x, y: tile.y, variant: outpostVariant(siege.variant) });
  }
  return positions;
};

/**
 * True when one of `auras` already gives at least `attackMult` against (x, y),
 * so a new engine of that strength would add nothing there. A weaker aura
 * doesn't count: a Siege Tower beside an old Siege Battery still raises attack.
 */
export const siegeAuraCovers = (auras: readonly OutpostPosition[], x: number, y: number, attackMult: number): boolean =>
  targetOutpostMult(auras, x, y) >= attackMult;
