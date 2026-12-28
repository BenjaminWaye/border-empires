// When a regiment on a player's flag is too worn to attack, and when it walks home to refill (owner 2026-12-28, "set
// and leave"). An attack counts regiments, hurt or not, so a flag left alone sent two regiments of 4 and 6 strength at
// garrisoned land as "2 regiments". Below REST_BELOW a regiment sits out its flag's battles, and as soon as the pool can
// refill it the flag holds its next attack until that regiment has left; regiment-flag-supply.ts sends it off and
// brings it back. A regiment whose home has fallen has nowhere to refill, so it fights on.
// The player's own attacks send worn regiments as before (regiment-manual-attack.ts).
import type { DomainTileState } from "@border-empires/game-domain";
import { REGIMENT_SIZE, regimentHomeAt, type FlagRegiment, type MusterState } from "@border-empires/shared";
import { simulationTileKey } from "../seed-state/seed-state.js";

/** A regiment on a flag worn below this rests. */
export const FLAG_REGIMENT_REST_BELOW = 70;

type Tiles = ReadonlyMap<string, DomainTileState>;

/** True for a worn regiment with a home to refill at. */
export const needsRest = (regiment: FlagRegiment, playerId: string, tiles: Tiles): boolean =>
  regiment.size < FLAG_REGIMENT_REST_BELOW && regimentHomeAt(tiles.get(simulationTileKey(regiment.homeX, regiment.homeY)), playerId)?.active === true;

/** The flag's regiments fit for a battle. */
export const fitForBattle = (regiments: readonly FlagRegiment[] | undefined, playerId: string, tiles: Tiles): FlagRegiment[] | undefined =>
  regiments?.filter((regiment) => !needsRest(regiment, playerId, tiles));

/** The flag's most worn regiment, when it needs rest and the pool can refill it. */
export const regimentDueRest = (muster: Pick<MusterState, "regiments">, player: { id: string; manpower: number }, tiles: Tiles): FlagRegiment | undefined => {
  let weakest: FlagRegiment | undefined;
  for (const regiment of muster.regiments ?? []) if ((!weakest || regiment.size < weakest.size) && needsRest(regiment, player.id, tiles)) weakest = regiment;
  return weakest && player.manpower >= REGIMENT_SIZE - weakest.size ? weakest : undefined;
};
