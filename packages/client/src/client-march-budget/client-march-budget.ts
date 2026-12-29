// How the Commit march sheet shares out the chosen manpower, by the server's own rule (shared march-budget.ts):
// fights on the way take a capped share, the target gets what is left. The sheet used to quote the target's odds
// at the whole commitment while the march spent it all on the first garrisoned tile (fast playtest run 6, pt-warlord).

import { isCommitOddsEligibleTarget, marchCommitAfterStep, marchStepCommit } from "@border-empires/shared";
import { attackFloorForPlayer } from "../client-attack-commit/client-attack-floor.js";
import type { ClientState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";

export type TileCommit = { committedManpower: number; baseMusterCost: number };

export type MarchBudget = {
  /** What each fight on the way commits against its own floor, by "x,y". */
  byTile: ReadonlyMap<string, TileCommit>;
  spentOnWay: number;
  leftForTarget: number;
};

export const marchBudget = (
  state: { tiles: ClientState["tiles"]; domainIds?: readonly string[] },
  input: {
    fights: ReadonlyArray<{ x: number; y: number; tile: Tile }>;
    target: { x: number; y: number };
    targetTile: Tile | undefined;
    commit: number;
    held: number;
    /** What the pool can still put in the flag; unknown counts as enough. */
    pool: number | undefined;
    nowMs: number;
  }
): MarchBudget => {
  const byTile = new Map<string, TileCommit>();
  const targetFloor = attackFloorForPlayer(state, input.targetTile);
  let commit = input.commit;
  let pool = Math.max(0, input.pool ?? Number.POSITIVE_INFINITY);
  let spentOnWay = 0;
  for (const { x, y, tile } of input.fights) {
    if (x === input.target.x && y === input.target.y) continue;
    const floor = attackFloorForPlayer(state, tile);
    const spent = marchStepCommit(tile, commit, floor, input.nowMs) ?? floor;
    byTile.set(`${x},${y}`, { committedManpower: isCommitOddsEligibleTarget(tile, input.nowMs) ? spent : floor, baseMusterCost: floor });
    commit = marchCommitAfterStep({ commit, spent, held: input.held, pool, targetFloor });
    pool -= spent;
    spentOnWay += spent;
  }
  return { byTile, spentOnWay, leftForTarget: commit };
};

/** "On the way: 1 fight, ~263 manpower. ~787 left for the target.", or "" when nothing is in the way. */
export const marchBudgetLine = (budget: MarchBudget, targetIsFight: boolean): string => {
  const fights = budget.byTile.size;
  if (fights === 0) return "";
  const way = `On the way: ${fights} ${fights === 1 ? "fight" : "fights"}, ~${Math.round(budget.spentOnWay)} manpower.`;
  return targetIsFight ? `${way} ~${Math.round(budget.leftForTarget)} left for the target.` : way;
};
