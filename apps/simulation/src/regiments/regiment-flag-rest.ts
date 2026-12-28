// When a regiment on a player's flag is too worn to attack, and where it recovers (owner 2026-12-28, "set and leave").
// An attack counts regiments, hurt or not, so a flag left alone sent two regiments of 4 and 6 strength at garrisoned
// land as "2 regiments". One worn below REST_BELOW rests until it is whole again (FlagRegiment.resting): it sits out the
// flag's battles, and while the pool can pay for it the flag holds its next attack.
//  - Inside the House's reach it heals on the flag (regiment-flag-heal.ts).
//  - Outside it walks home, refills and comes back (regiment-flag-supply.ts). With its home fallen too it has nowhere
//    to recover, so it fights on.
// The player's own attacks send worn regiments as before (regiment-manual-attack.ts).
import type { DomainTileState } from "@border-empires/game-domain";
import { REGIMENT_SIZE, regimentHomeAt, type FlagRegiment, type MusterState } from "@border-empires/shared";
import { simulationTileKey } from "../seed-state/seed-state.js";
import { REGIMENT_REFILL_STEP } from "./regiment-refill.js";

/** A regiment on a flag worn below this rests. */
export const FLAG_REGIMENT_REST_BELOW = 70;

/** Where the flag stands: its House, the map, and whether it is inside that House's reach. */
export type FlagGround = { playerId: string; tiles: ReadonlyMap<string, DomainTileState>; inReach: boolean };

/** True for a regiment worn enough to rest that has somewhere to recover. */
export const needsRest = (regiment: FlagRegiment, ground: FlagGround): boolean =>
  (regiment.size < FLAG_REGIMENT_REST_BELOW || regiment.resting === true) &&
  (ground.inReach || regimentHomeAt(ground.tiles.get(simulationTileKey(regiment.homeX, regiment.homeY)), ground.playerId)?.active === true);

/** The flag's regiments fit for a battle. */
export const fitForBattle = (regiments: readonly FlagRegiment[] | undefined, ground: FlagGround): FlagRegiment[] | undefined =>
  regiments?.filter((regiment) => !needsRest(regiment, ground));

/** The flag's most worn regiment, when it needs rest and the pool can pay for it: all of it for the walk home, a step on the flag. */
export const regimentDueRest = (muster: Pick<MusterState, "regiments">, manpower: number, ground: FlagGround): FlagRegiment | undefined => {
  let weakest: FlagRegiment | undefined;
  for (const regiment of muster.regiments ?? []) if ((!weakest || regiment.size < weakest.size) && needsRest(regiment, ground)) weakest = regiment;
  if (!weakest) return undefined;
  const missing = REGIMENT_SIZE - weakest.size;
  return manpower >= (ground.inReach ? Math.min(REGIMENT_REFILL_STEP, missing) : missing) ? weakest : undefined;
};
