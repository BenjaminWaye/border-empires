// A home the House took down itself (owner 2026-12-27): a fort removed, or an AFC gone, while its tile is still the
// House's. Its regiments walk to the House's nearest town with room instead of being lost with it. A home that
// fell (its tile taken) loses the ones in it, waiting or training; one that was away, on a flag or marching, walks to a
// town with room too (owner 2026-12-27; regiments-runtime.ts tickPlayer).
import type { DomainTileState } from "@border-empires/game-domain";
import { homedRegimentCount, regimentHomeAt, regimentMarchMs, type FlagRegiment, type RegimentState, wrappedChebyshevDistance } from "@border-empires/shared";
import { simulationTileKey } from "../seed-state/seed-state.js";

export type RegimentRehomeInput = {
  readonly playerId: string;
  readonly tiles: ReadonlyMap<string, DomainTileState>;
  /** The House's tiles (summaryForPlayer.territoryTileKeys): its towns, AFCs and forts are among them. */
  readonly tileKeys: Iterable<string>;
  /** All the House's regiments (they count against a town's places) and those on its flags. */
  readonly regiments: readonly RegimentState[];
  readonly onFlags: readonly FlagRegiment[];
  readonly now: number;
};

const parseKey = (key: string): { x: number; y: number } | undefined => {
  const [x, y] = key.split(",").map(Number);
  return Number.isInteger(x) && Number.isInteger(y) ? { x: x as number, y: y as number } : undefined;
};

/**
 * The House's nearest home with a free place, from (x, y): towns only by default, a town or AFC ("base"), or any town, AFC or fort.
 * Undefined when none has room. Ties go to the lower row, then the lower column.
 */
export const nearestHomeWithRoom = (input: Omit<RegimentRehomeInput, "now">, x: number, y: number, kinds: "town" | "base" | "any" = "town"): { x: number; y: number } | undefined => {
  let best: { x: number; y: number; distance: number } | undefined;
  for (const key of input.tileKeys) {
    const home = regimentHomeAt(input.tiles.get(key), input.playerId);
    if (!home || !home.active || (kinds === "town" && home.kind !== "town") || (kinds === "base" && home.kind === "fort")) continue;
    const at = parseKey(key);
    if (!at) continue;
    if (homedRegimentCount(input.regiments, input.onFlags, at.x, at.y) >= home.capacity) continue;
    const distance = wrappedChebyshevDistance(at.x, at.y, x, y);
    if (!best || distance < best.distance || (distance === best.distance && (at.y < best.y || (at.y === best.y && at.x < best.x)))) best = { ...at, distance };
  }
  return best ? { x: best.x, y: best.y } : undefined;
};

/**
 * Moves a regiment whose home is gone to the nearest town with room; false when it is lost instead (it was in
 * a home that fell, or no town has room). It sets off from where it is: its old home, or the end of its march.
 * A regiment still training finishes on time and waits in the new town.
 */
export const rehomeRegiment = (regiment: RegimentState, input: RegimentRehomeInput): boolean => {
  if (regiment.status !== "MARCHING" && input.tiles.get(simulationTileKey(regiment.homeX, regiment.homeY))?.ownerId !== input.playerId) return false;
  const fromX = regiment.status === "MARCHING" ? regiment.targetX ?? regiment.homeX : regiment.homeX;
  const fromY = regiment.status === "MARCHING" ? regiment.targetY ?? regiment.homeY : regiment.homeY;
  const town = nearestHomeWithRoom(input, fromX, fromY);
  if (!town) return false;
  regiment.homeX = town.x;
  regiment.homeY = town.y;
  if (regiment.status === "TRAINING") return true;
  regiment.status = "MARCHING";
  regiment.targetX = town.x;
  regiment.targetY = town.y;
  regiment.departedAt = input.now;
  regiment.arrivesAt = input.now + regimentMarchMs(fromX, fromY, town.x, town.y);
  regiment.returning = true;
  regiment.fromX = fromX;
  regiment.fromY = fromY;
  delete regiment.refilledAt;
  return true;
};
