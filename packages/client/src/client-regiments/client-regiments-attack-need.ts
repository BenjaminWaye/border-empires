// The regiment sheets' one line for a target: what the attack takes and what the paying flag holds.
import { MUSTER_REMOTE_FUNDING_RADIUS_TILES } from "../client-muster-attack-gate/client-muster-attack-gate.js";
import { REGIMENT_SIZE } from "@border-empires/shared";
import { chebyshevDistanceClient } from "../client-tile-action-support/client-tile-action-support.js";
import type { ClientState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";
import { campRegimentCommit, isRegimentCampTarget, regimentAttackNeedLine, regimentAttackRatio, regimentBattleAt, regimentsNeeded, regimentSizedAttackTarget } from "./client-regiments-attack-sheet.js";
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
  const flag = origin ? payingRegimentFlag(state, origin, regimentsNeeded(battle, ratio)) : undefined;
  return regimentAttackNeedLine(battle, ratio, flag);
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
  return regimentAttackNeedLine(regimentBattleAt(state.me, tile), ratio, state.tiles.get(keyFor(origin.x, origin.y)));
};

/**
 * What an attack on `tile` draws from a flag, in full regiments' manpower: a worn regiment counts as a whole one, as
 * the server counts it. Undefined for land that keeps its own cost (a frontier tile). Before the preview says what
 * defends the tile, its garrison counts alone.
 */
export const regimentAttackDraw = (me: string, tile: Tile, commitManpower: number, floor: number): number | undefined => {
  if (!regimentSizedAttackTarget(me, tile)) return undefined;
  if (isRegimentCampTarget(tile)) return campRegimentCommit(floor);
  const ratio = regimentAttackRatio(commitManpower, floor);
  const battle = regimentBattleAt(me, tile);
  return (battle ? regimentsNeeded(battle, ratio) : ratio) * REGIMENT_SIZE;
};
