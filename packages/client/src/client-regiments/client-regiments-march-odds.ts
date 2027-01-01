// What the march sheet and the arrow's labels score an enemy tile with while regiments are on. A House's garrisoned
// land is a battle with its own odds at the effort's ratio; an Insurgent camp is a single roll that each regiment lifts.
// Without this the march sheet read the single roll scaled by manpower: 29% for a battle at 100% (playtest 2026-12-27).
import { attackFloorForPlayer } from "../client-attack-commit/client-attack-floor.js";
import type { ClientState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";
import { campRegimentCommit, regimentAttackRatio, regimentBattleAt, regimentSizedAttackTarget } from "./client-regiments-attack-sheet.js";

/** `strength`: the men who really go, when some of the regiments are worn. */
type Commit = { committedManpower: number; baseMusterCost: number; strength?: number | undefined };

/** The scoring inputs that replace a tile's manpower-scaled ones, or undefined where the manpower rule still holds. */
export const regimentTileOdds = (
  state: Pick<ClientState, "me"> & Partial<Pick<ClientState, "tiles" | "domainIds">>,
  tile: Tile,
  commit: Commit | undefined
): (Commit & { baseWinChance?: number; knownShieldAmount?: number }) | undefined => {
  if (!regimentSizedAttackTarget(state.me, tile)) return undefined;
  const floor = attackFloorForPlayer(state, tile);
  const ratio = commit ? regimentAttackRatio(commit.committedManpower, commit.baseMusterCost) : regimentAttackRatio(floor, floor);
  const winChance = regimentBattleAt(state.me, tile)?.odds.find((o) => o.ratio === ratio)?.winChance;
  // The battle's odds are final: nothing scales them further, and no shield flag is matched in a battle.
  if (winChance !== undefined) return { committedManpower: floor, baseMusterCost: floor, baseWinChance: winChance, knownShieldAmount: 0 };
  // Scaling the effort down for worn regiments snapped it to a lower one: three read the same 58% as two (six-player
  // playtest 2027-01-07, pt-grandparent). The server rolls with the men there are.
  return { committedManpower: commit?.strength ?? campRegimentCommit(floor, ratio), baseMusterCost: floor };
};
