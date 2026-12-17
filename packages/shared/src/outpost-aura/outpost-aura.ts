import {
  DREAD_TOWER_ATTACK_MULT,
  SIEGE_BATTERY_ATTACK_MULT,
  SIEGE_TOWER_ATTACK_MULT,
  WORLD_HEIGHT,
  WORLD_WIDTH
} from "../config.js";

/**
 * How far (Chebyshev tiles) each siege tier's attack bonus reaches: every tier
 * one tile further than the one below (owner decision 2026-12-16).
 */
export const SIEGE_RANGE_BY_VARIANT = {
  SIEGE_BATTERY: 5,
  SIEGE_TOWER: 6,
  DREAD_TOWER: 7
} as const satisfies Record<"SIEGE_BATTERY" | "SIEGE_TOWER" | "DREAD_TOWER", number>;

/** Range of a siege engine's variant; an unknown or missing variant is a base Siege Battery, as in combat. */
export const siegeRangeRadius = (variant: string | undefined): number =>
  variant === "SIEGE_TOWER" || variant === "DREAD_TOWER" ? SIEGE_RANGE_BY_VARIANT[variant] : SIEGE_RANGE_BY_VARIANT.SIEGE_BATTERY;

/**
 * The longest siege range (the Dread Tower's): the bound for any scan around a
 * target. Each engine then only counts within its own siegeRangeRadius.
 */
export const OUTPOST_AURA_RADIUS = SIEGE_RANGE_BY_VARIANT.DREAD_TOWER;

/**
 * Minimal tile shape needed to evaluate outpost aura contribution. Both the
 * simulation runtime (parsed `DomainTileState`) and the realtime gateway
 * preview (JSON-decoded structure blobs) project their tiles into this shape
 * so the per-tile rule lives in one place.
 */
export type OutpostAuraTileFacts = {
  ownerId?: string | undefined;
  siegeBattery?: { ownerId?: string | undefined; status?: string | undefined; variant?: string | undefined } | undefined;
  economicStructure?: { ownerId?: string | undefined; type?: string | undefined; status?: string | undefined } | undefined;
};

/**
 * Returns the multiplier this single tile contributes to a player's attack
 * aura, accounting for per-variant multipliers.
 *
 * Siege Batteries can be built on FRONTIER tiles (they skip the SETTLED
 * placement requirement) and their attack bonus applies there too — unlike
 * other structures' auras, this one isn't gated on the tile being settled.
 */
export const tileOutpostMult = (
  tile: OutpostAuraTileFacts,
  playerId: string
): { mult: number } => {
  if (tile.ownerId !== playerId) return { mult: 1 };
  if (
    tile.siegeBattery?.ownerId === playerId &&
    tile.siegeBattery.status === "active"
  ) {
    const variant = tile.siegeBattery.variant;
    if (variant === "SIEGE_TOWER") return { mult: SIEGE_TOWER_ATTACK_MULT };
    if (variant === "DREAD_TOWER") return { mult: DREAD_TOWER_ATTACK_MULT };
    // Default: SIEGE_BATTERY (or undefined variant → treat as SIEGE_BATTERY)
    return { mult: SIEGE_BATTERY_ATTACK_MULT };
  }
  return { mult: 1 };
};

/** Outpost-family variants that can contribute an attack aura (Relay Beacon does not). */
export type OutpostVariant = "SIEGE_BATTERY" | "SIEGE_TOWER" | "DREAD_TOWER";

/**
 * Minimal position + variant descriptor needed to evaluate outpost aura from
 * an outpost list. Use with `targetOutpostMult` to avoid tile-grid scanning.
 */
export type OutpostPosition = {
  x: number;
  y: number;
  variant: OutpostVariant;
};

/** Returns the attack multiplier for a single outpost variant. */
const multiplierFor = (variant: OutpostVariant): number => {
  if (variant === "DREAD_TOWER") return DREAD_TOWER_ATTACK_MULT;
  if (variant === "SIEGE_TOWER") return SIEGE_TOWER_ATTACK_MULT;
  return SIEGE_BATTERY_ATTACK_MULT;
};

/** Wrapped Chebyshev distance between two world positions. */
const chebyshevWithWrap = (ax: number, ay: number, bx: number, by: number): number => {
  const dxRaw = Math.abs(ax - bx);
  const dyRaw = Math.abs(ay - by);
  const dx = Math.min(dxRaw, WORLD_WIDTH - dxRaw);
  const dy = Math.min(dyRaw, WORLD_HEIGHT - dyRaw);
  return Math.max(dx, dy);
};

/**
 * Given an explicit list of the player's active outposts, returns the best
 * attack multiplier for an attack against `(targetX, targetY)`.
 *
 * Iterates the outpost list (O(outposts)) instead of scanning a tile grid
 * (O(radius²)), which is significantly faster when the player has few outposts.
 *
 * Wraps around world edges. Multiple overlapping auras: max multiplier wins.
 * Short-circuits immediately on DREAD_TOWER (maximum possible multiplier).
 */
export const targetOutpostMult = (
  outposts: ReadonlyArray<OutpostPosition>,
  targetX: number,
  targetY: number
): number => {
  let bestMult = 1;
  for (const op of outposts) {
    const dist = chebyshevWithWrap(op.x, op.y, targetX, targetY);
    if (dist > siegeRangeRadius(op.variant)) continue;
    const mult = multiplierFor(op.variant);
    if (mult >= DREAD_TOWER_ATTACK_MULT) return mult; // short-circuit: max possible
    if (mult > bestMult) bestMult = mult;
  }
  return bestMult;
};

/**
 * Scans a Chebyshev-distance-`OUTPOST_AURA_RADIUS` square around
 * `(targetX, targetY)` and returns the best attacker-side outpost multiplier
 * the player owns inside that area. The bonus applies based on whether the
 * **target tile** is within that engine's own tier range (siegeRangeRadius) of a friendly siege structure.
 * Wraps around world edges. Multiple overlapping auras: max multiplier wins.
 *
 * The caller provides `getTile` which returns whatever it has on hand
 * (parsed object, decoded JSON, etc.) projected into `OutpostAuraTileFacts`.
 *
 * @deprecated Use `targetOutpostMult` instead — it iterates the player's
 * outpost list directly (O(outposts)) rather than scanning 121 tiles
 * (O(radius²)). Keep this for callers that don't have a pre-built outpost
 * list (e.g. the realtime gateway preview).
 */
export const scanOutpostMult = (
  playerId: string,
  targetX: number,
  targetY: number,
  getTile: (x: number, y: number) => OutpostAuraTileFacts | undefined
): number => {
  let bestMult = 1;
  for (let dy = -OUTPOST_AURA_RADIUS; dy <= OUTPOST_AURA_RADIUS; dy += 1) {
    for (let dx = -OUTPOST_AURA_RADIUS; dx <= OUTPOST_AURA_RADIUS; dx += 1) {
      const wrappedX = ((targetX + dx) % WORLD_WIDTH + WORLD_WIDTH) % WORLD_WIDTH;
      const wrappedY = ((targetY + dy) % WORLD_HEIGHT + WORLD_HEIGHT) % WORLD_HEIGHT;
      const tile = getTile(wrappedX, wrappedY);
      if (!tile) continue;
      // The scan box is the longest range; each engine reaches only its own.
      if (Math.max(Math.abs(dx), Math.abs(dy)) > siegeRangeRadius(tile.siegeBattery?.variant)) continue;
      const contribution = tileOutpostMult(tile, playerId);
      if (contribution.mult > bestMult) {
        bestMult = contribution.mult;
        // DREAD_TOWER_ATTACK_MULT is the maximum possible — no need to scan further.
        if (bestMult >= DREAD_TOWER_ATTACK_MULT) return bestMult;
      }
    }
  }
  return bestMult;
};
