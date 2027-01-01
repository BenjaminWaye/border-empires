// An army on the march crosses land nobody defends at twice the pace (six-player playtest 2027-01-07): at 15 s a tile and
// the walk, 25 tiles took eight minutes, and three of six players closed the game with their army a few tiles short of
// its first battle. Battles and camps keep their own time, and so does a flag that stays on its post.
import { ARMY_OPEN_LAND_PACE, regimentsEnabled } from "@border-empires/shared";
import type { DomainTileState } from "@border-empires/game-domain";
import { regimentBattleGround } from "./regiment-battle-attack.js";

/** What `ms` of claiming or fighting for `target` takes the army that came from `flag`; without an army on a march, `ms`. */
export const armyPaceMs = (ms: number, player: { id: string; isAi?: boolean | undefined }, flag: DomainTileState | undefined, target: DomainTileState | undefined): number => {
  const muster = flag?.muster;
  // AI Houses' flags don't go along with their regiments (regiment-march-move.ts), so they march at the old pace.
  if (!regimentsEnabled() || player.isAi !== false || muster?.ownerId !== player.id || muster.mode !== "MARCH" || !muster.regiments?.length) return ms;
  return target && !regimentBattleGround(target) ? Math.round(ms * ARMY_OPEN_LAND_PACE) : ms;
};
