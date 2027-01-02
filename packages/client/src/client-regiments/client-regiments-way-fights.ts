// What the March card says of the fights before its target, and of a target out of sight (six-player playtest round 22,
// pt-predator): "Win chance 100%" for a town last seen the day before, and the tile in front of it beat three regiments.
import type { Tile } from "../client-types.js";
import { regimentSizedAttackTarget } from "./client-regiments-attack-sheet.js";
import { regimentBattleWinChanceAt } from "./client-regiments-battle-odds.js";

/** How much worse than the target's a fight on the way is before it is named. */
const WORSE_BY = 0.1;

/** "Hardest fight on the way: 42% at (390, 59)"; "" when none seen there is clearly worse than the target's. */
export const hardestOnTheWayLine = (me: string, way: readonly Tile[], target: { x: number; y: number }, ratio: number): string => {
  const chanceAt = (at: { x: number; y: number }): number | undefined => regimentBattleWinChanceAt(`${at.x},${at.y}`, ratio);
  let worst: { x: number; y: number; chance: number } | undefined;
  for (const tile of way) {
    if ((tile.x === target.x && tile.y === target.y) || !regimentSizedAttackTarget(me, tile)) continue;
    const chance = chanceAt(tile);
    if (chance !== undefined && (!worst || chance < worst.chance)) worst = { x: tile.x, y: tile.y, chance };
  }
  if (!worst || worst.chance > (chanceAt(target) ?? 1) - WORSE_BY) return "";
  return `Hardest fight on the way: ${Math.round(worst.chance * 100)}% at (${worst.x}, ${worst.y})`;
};

/** An enemy's land out of sight is shown as it was last seen: the odds are for that. */
export const outOfSightLine = (me: string, target: Pick<Tile, "ownerId" | "fogged"> | undefined): string =>
  target?.fogged === true && target.ownerId && target.ownerId !== me ? "Out of sight: may be better guarded by now" : "";
