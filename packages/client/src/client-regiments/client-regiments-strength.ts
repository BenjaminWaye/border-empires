// How hurt a regiment is (owner 2026-12-23: "I'd like to be able to see the damage that each regiment has
// taken"). A regiment is trained at REGIMENT_SIZE; a battle it defends takes strength off it (regiment-battle.ts),
// and nothing heals it yet (docs/standing-regiments-plan.md), so the lines say what it has left and what it lost.
import { REGIMENT_SIZE, type RegimentState } from "@border-empires/shared";

/** Strength lost so far: 0 for a full regiment. */
export const regimentDamage = (regiment: Pick<RegimentState, "size">): number => Math.max(0, REGIMENT_SIZE - Math.round(regiment.size));

/** "100 strength", or "64 of 100 · lost 36" for a hurt one. */
export const regimentStrengthText = (regiment: Pick<RegimentState, "size">): string => {
  const lost = regimentDamage(regiment);
  return lost === 0 ? `${REGIMENT_SIZE} strength` : `${Math.round(regiment.size)} of ${REGIMENT_SIZE} · lost ${lost}`;
};
