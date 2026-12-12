import { targetOutpostMult, type OutpostPosition } from "@border-empires/shared";

type SiegeCoverageTile = {
  x: number;
  y: number;
  siegeBattery?: { ownerId?: string | undefined; status?: string | undefined } | null | undefined;
};

/**
 * Positions of the player's own siege engines whose attack aura already
 * covers (or soon will cover) the ground around them: active ones and ones
 * still under construction. A battery being removed doesn't count.
 *
 * Overlapping auras don't stack -- `targetOutpostMult` takes the best one --
 * so a second battery whose targets all sit inside an existing aura adds no
 * attack at all. The planner tile view carries no siege variant, so every
 * engine counts as a base Siege Battery here; the AI only builds fresh siege
 * engines at its best tier, so this never blocks a real tier gain.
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
    positions.push({ x: tile.x, y: tile.y, variant: "SIEGE_BATTERY" });
  }
  return positions;
};

/** True when one of `auras` already gives an attack bonus against (x, y). */
export const siegeAuraCovers = (auras: readonly OutpostPosition[], x: number, y: number): boolean =>
  auras.length > 0 && targetOutpostMult(auras, x, y) > 1;
