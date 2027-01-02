// What Expand To's hardest fight takes, with regiments on. A route was offered as "6 attacks, 370 manpower", stood still
// two minutes later with "Needs 10+ regiments" for a player who may own 7, and was offered again at the same price
// (six-player playtest 2027-01-01, pt-techtree).
import { regimentEffortRatio, type WaypointPlan, type WaypointStep } from "@border-empires/shared";
import { attackEffortFloorForTarget } from "../client-attack-commit/client-attack-commit.js";
import { MAX_MARCH_WAY_PREVIEWS, requestMarchWinChancePreview } from "../client-march-win-chance-preview/client-march-win-chance-preview.js";
import { regimentSheetCall } from "../client-regiments/client-regiments-attack-need.js";
import { isRegimentCampTarget, regimentBattleAt, regimentSizedAttackTarget } from "../client-regiments/client-regiments-attack-sheet.js";
import type { ClientState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";

type FightState = Pick<ClientState, "tiles" | "me"> & Partial<Pick<ClientState, "domainIds" | "manpower" | "musterTransitByCommand">>;
type Key = (x: number, y: number) => string;
type Fight = { step: WaypointStep; tile: Tile };

/** The effort a route attacks with: the server's own when an attack names none. */
const ROUTE_RATIO = regimentEffortRatio(undefined);
/** How long the question waits for the server's count of who defends. */
const ODDS_WAIT_MS = 900;
const ODDS_CHECK_MS = 75;

/** The attacks on the route that take whole regiments: garrisoned land and camps. */
const regimentFights = (plan: WaypointPlan, state: FightState, keyFor: Key): Fight[] =>
  plan.steps.flatMap((step) => {
    const tile = step.action === "ATTACK" ? state.tiles.get(keyFor(step.target.x, step.target.y)) : undefined;
    return tile && regimentSizedAttackTarget(state.me, tile) ? [{ step, tile }] : [];
  });

export type HardestFight = { line: string; beyondReach: boolean };

/** "The hardest fight needs 10 regiments. You can raise 7.", or "… needs 4 regiments · 85% to win."; undefined without such a fight. */
export const hardestFight = (plan: WaypointPlan, state: FightState, keyFor: Key): HardestFight | undefined => {
  let worst: { need: number; missing: number; chance: number | undefined } | undefined;
  for (const { step, tile } of regimentFights(plan, state, keyFor)) {
    const origin = state.tiles.get(keyFor(step.origin.x, step.origin.y));
    const call = regimentSheetCall(state, origin, tile, ROUTE_RATIO, attackEffortFloorForTarget(tile, state));
    if (!call) continue;
    const chance = regimentBattleAt(state.me, tile)?.odds.find((o) => o.ratio === ROUTE_RATIO)?.winChance;
    if (!worst || call.need > worst.need || (call.need === worst.need && (chance ?? 1) < (worst.chance ?? 1))) worst = { need: call.need, missing: call.missing, chance };
  }
  if (!worst) return undefined;
  const needs = `The hardest fight needs ${worst.need} regiment${worst.need === 1 ? "" : "s"}`;
  if (worst.missing > 0) return { line: `${needs}. You can raise ${worst.need - worst.missing}.`, beyondReach: true };
  return { line: `${needs}${worst.chance === undefined ? "" : ` · ${Math.round(worst.chance * 100)}% to win`}.`, beyondReach: false };
};

/**
 * Asks the server who defends the first garrisoned tiles on the way, and runs `then` once it has answered for all of them
 * or ODDS_WAIT_MS has passed. Runs it at once when there is nothing to ask.
 */
export const withRouteOdds = (plan: WaypointPlan, state: FightState, keyFor: Key, send: ((payload: unknown) => boolean) | undefined, then: () => void): void => {
  const asked = send ? regimentFights(plan, state, keyFor).filter(({ tile }) => !isRegimentCampTarget(tile) && !regimentBattleAt(state.me, tile)).slice(0, MAX_MARCH_WAY_PREVIEWS) : [];
  if (!send || asked.length === 0) return then();
  for (const { step } of asked) requestMarchWinChancePreview(step.origin, step.target, send);
  const until = Date.now() + ODDS_WAIT_MS;
  const check = (): void => {
    if (Date.now() >= until || asked.every(({ tile }) => regimentBattleAt(state.me, tile))) then();
    else setTimeout(check, ODDS_CHECK_MS);
  };
  setTimeout(check, ODDS_CHECK_MS);
};
