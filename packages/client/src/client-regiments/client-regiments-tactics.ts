// What the attack and march sheets say about where your flags stand and whether the army can heal at its goal
// (shared regiments/regiment-tactics.ts; owner 2026-12-31: placing, planning and supplying regiments should be fun).
import { REGIMENT_FLANK_MULT, flankingFlag, type RegimentFlagFacts } from "@border-empires/shared";
import type { ClientState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";
import { regimentBattleAt, regimentSizedAttackTarget } from "./client-regiments-attack-sheet.js";

type Point = { x: number; y: number };
type TacticsState = Pick<ClientState, "me" | "tiles"> & Partial<Pick<ClientState, "serverReach">>;

const BONUS = `+${Math.round((REGIMENT_FLANK_MULT - 1) * 100)}%`;

/** Your flags with regiments on them; `moved` puts a marching flag where it will attack from. */
const ownRegimentFlags = (state: TacticsState, moved?: { from: Point; to: Point }): RegimentFlagFacts[] => {
  const flags: RegimentFlagFacts[] = [];
  for (const { x, y, muster } of state.tiles.values()) {
    if (muster?.ownerId !== state.me || !muster.regiments?.length) continue;
    const at = moved && moved.from.x === x && moved.from.y === y ? moved.to : { x, y };
    flags.push({ ...at, regiments: muster.regiments.map(({ size, wins }) => ({ size, wins: wins ?? 0 })) });
  }
  return flags;
};

/**
 * "Flanked from (12, 8) · +25% attack", or how to get it; "" for land that takes no battle. `launch` is the tile the
 * attack comes from; `marchFrom` the flag's place now, when it still has to walk there.
 */
export const flankLine = (state: TacticsState, launch: Point | undefined, target: Tile | undefined, marchFrom?: Point): string => {
  if (!launch || !target || !regimentSizedAttackTarget(state.me, target)) return "";
  const flank = flankingFlag(launch, target, ownRegimentFlags(state, marchFrom && { from: marchFrom, to: launch }));
  // The odds shown are the server's: never claim a flank they leave out.
  if (flank && regimentBattleAt(state.me, target)?.flanked !== false) return `Flanked from (${flank.x}, ${flank.y}) · ${BONUS} attack`;
  return `No flank · a second flag on another side: ${BONUS}`;
};

/** Warns that hurt regiments won't heal at the march's goal; "" inside your supply, at a town (it brings its own), or unknown. */
export const goalSupplyLine = (state: TacticsState, target: Tile | undefined): string =>
  !target || !state.serverReach || target.town || state.serverReach.has(`${target.x},${target.y}`) ? "" : "Out of supply there: no healing";
