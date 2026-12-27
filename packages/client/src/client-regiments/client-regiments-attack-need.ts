// The regiment Attack sheet's spend line for one target: what a battle needs and what the paying flag holds, once
// the preview says the target is a battle; else the plain "Sends 1 regiment at open land…" line.
import { MUSTER_REMOTE_FUNDING_RADIUS_TILES } from "../client-muster-attack-gate/client-muster-attack-gate.js";
import { chebyshevDistanceClient } from "../client-tile-action-support/client-tile-action-support.js";
import type { ClientState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";
import { regimentAttackNeedLine, regimentAttackSpendLine, regimentBattleAt, regimentSizedAttackTarget } from "./client-regiments-attack-sheet.js";
import { regimentBattleOddsFor } from "./client-regiments-battle-odds.js";

/**
 * The flag an attack from `origin` draws on, as the sim picks it (resolveMusterSource): the nearest of yours in
 * range that holds `need` regiments, else the nearest one, which waits for the rest (playtest 2026-12-27: the
 * sheet named a flag of 1 while the flag of 6 beside it fought the battle).
 */
export const payingRegimentFlag = (state: Pick<ClientState, "tiles" | "me">, origin: Pick<Tile, "x" | "y">, need: number): Tile | undefined => {
  let best: { tile: Tile; enough: boolean; dist: number } | undefined;
  for (const tile of state.tiles.values()) {
    if (tile.muster?.ownerId !== state.me) continue;
    const dist = chebyshevDistanceClient(tile.x, tile.y, origin.x, origin.y);
    if (dist > MUSTER_REMOTE_FUNDING_RADIUS_TILES) continue;
    const enough = (tile.muster.regiments?.length ?? 0) >= need;
    if (!best || (enough !== best.enough ? enough : dist < best.dist)) best = { tile, enough, dist };
  }
  return best?.tile;
};

export const regimentSheetSpendLine = (
  state: Pick<ClientState, "tiles" | "me">,
  origin: Tile | undefined,
  target: Tile,
  ratio: number,
  keyFor: (x: number, y: number) => string
): string => {
  const battle = regimentBattleOddsFor(keyFor(target.x, target.y));
  const need = battle?.odds.find((o) => o.ratio === ratio)?.regiments ?? 1;
  const flag = origin ? payingRegimentFlag(state, origin, need) : undefined;
  return regimentAttackNeedLine(battle, ratio, flag) ?? regimentAttackSpendLine(ratio);
};

/** The march sheet's line: what the flag at `origin` needs for the target it marches on, "" for land nobody guards. */
export const regimentMarchSpendLine = (
  state: Pick<ClientState, "tiles" | "me">,
  origin: Pick<Tile, "x" | "y">,
  target: Pick<Tile, "x" | "y">,
  ratio: number,
  keyFor: (x: number, y: number) => string
): string => {
  const tile = state.tiles.get(keyFor(target.x, target.y));
  if (!tile || !regimentSizedAttackTarget(state.me, tile)) return "";
  return regimentAttackNeedLine(regimentBattleAt(state.me, tile), ratio, state.tiles.get(keyFor(origin.x, origin.y))) ?? regimentAttackSpendLine(ratio);
};
