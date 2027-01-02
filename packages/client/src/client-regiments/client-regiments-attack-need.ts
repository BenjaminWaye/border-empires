// What the regiment sheets call for a target: which flag pays, what stands on it and what has to come.
import { MUSTER_REMOTE_FUNDING_RADIUS_TILES } from "../client-muster-attack-gate/client-muster-attack-gate.js";
import { chebyshevDistanceClient } from "../client-tile-action-support/client-tile-action-support.js";
import type { ClientState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";
import { regimentEffortRatioFor } from "../client-muster-advance-effort/client-muster-advance-effort.js";
import type { MusterCommitPreset } from "../client-muster-commit-tab/client-muster-commit-tab.js";
import { regimentsForAttack } from "./client-regiments-attack-sheet.js";
import { freshAtHome } from "./client-regiments-worn.js";
import { regimentCallPlan, type RegimentCallPlan, type RegimentCallState } from "./client-regiments-call-plan.js";

type Point = { x: number; y: number };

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

/** What an attack on `target` from `origin` calls at `ratio`; undefined for land that keeps its own cost. */
export const regimentSheetCall = (state: RegimentCallState, origin: Tile | undefined, target: Tile, ratio: number, floor: number): RegimentCallPlan | undefined => {
  const need = regimentsForAttack(state.me, target, ratio, floor);
  if (need === undefined) return undefined;
  // With no flag in reach the attack raises one near its origin.
  return regimentCallPlan(state, (origin && payingRegimentFlag(state, origin, need)) ?? origin ?? target, need);
};

/** The same for a march from `origin`, whose flag may not stand yet. */
export const regimentMarchCall = (state: RegimentCallState, origin: Point, target: Point, ratio: number, floor: number, keyFor: (x: number, y: number) => string): RegimentCallPlan | undefined => {
  const tile = state.tiles.get(keyFor(target.x, target.y));
  const need = tile && regimentsForAttack(state.me, tile, ratio, floor);
  if (need !== undefined) return regimentCallPlan(state, origin, need);
  // Open hostile land keeps its own cost, but somebody has to walk there: "Win chance 100%, reaches in ~5s" from a flag
  // with no regiments (six-player playtest 2027-01-01, pt-grandparent).
  if (tile?.ownerId === state.me || (tile && tile.terrain !== "LAND")) return undefined;
  // The effort brings that many of the ones standing ready, as the server calls them (sim regiment-march-call.ts); none trains for it.
  const one = regimentCallPlan(state, origin, 1);
  const canCome = one.here + one.bound + freshAtHome(state, origin);
  // Nobody's land is claimed from the pool: the ready ones go along, and none trains for it.
  if (!tile?.ownerId && canCome === 0) return undefined;
  return { ...regimentCallPlan(state, origin, Math.max(1, Math.min(ratio, canCome))), open: true };
};

/** The effort a sheet opens on: Normal, or Light when only Light's regiments can be raised. */
export const openingRegimentPreset = (callAt: (ratio: number) => RegimentCallPlan | undefined): MusterCommitPreset =>
  (callAt(regimentEffortRatioFor("normal"))?.missing ?? 0) > 0 && callAt(regimentEffortRatioFor("light"))?.missing === 0 ? "light" : "normal";
