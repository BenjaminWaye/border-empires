// Attack Region with standing regiments on. Six-player playtest 2026-12-29 (pt-predator): the sheet said "51 tiles ·
// Spends 765 MP", the front stopped at 18 with hundreds of manpower left, because the follow-ups only spent what the
// flags held. Now the sheet says how many regiments the region takes and how far the player's manpower reaches, and
// the front calls more regiments, or waits for worn ones to heal, before it says it is over.
import { REGIMENT_SIZE } from "@border-empires/shared";
import { attackEffortFloorForTarget } from "../client-attack-commit/client-attack-commit.js";
import type { EffortGoGate } from "../client-effort-confirm-sheet/client-effort-go-gate-section.js";
import { flagsFillFromRegimentsOnly } from "../client-regiments/client-regiments-flag-note.js";
import { payingRegimentFlag } from "../client-regiments/client-regiments-attack-need.js";
import { regimentAttackDraw } from "../client-regiments/client-regiments-attack-sheet.js";
import { regimentCallLine, regimentCallPlan } from "../client-regiments/client-regiments-call-plan.js";
import { refillingFor } from "../client-regiments/client-regiments-flag-actions.js";
import { ownFlagRegiments } from "../client-regiments/client-regiments-on-flag.js";
import { callRegimentsToFlag } from "../client-regiments/client-regiments-parked-attack.js";
import { clientRegiments, regimentsAreUnpaid } from "../client-regiments/client-regiments-state.js";
import type { ClientState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";

export type RegionCost = { tile: Tile; commit: number };

/** The pool must hold this much before a worn regiment heals (sim regiment-refill.ts). */
const HEAL_STEP = 10;

/**
 * Regiments these attacks take, roughly: frontier wears them down by its cost, tile after tile; a battle gives its
 * survivors back, so only the biggest one counts.
 */
export const regimentsForRegion = (state: Pick<ClientState, "me" | "tiles"> & Partial<Pick<ClientState, "domainIds">>, costs: readonly RegionCost[]): number => {
  let worn = 0;
  let biggest = 0;
  for (const { tile, commit } of costs) {
    const draw = regimentAttackDraw(state.me, tile, commit, attackEffortFloorForTarget(tile, state));
    if (draw === undefined) worn += commit;
    else biggest = Math.max(biggest, draw / REGIMENT_SIZE);
  }
  return Math.ceil(worn / REGIMENT_SIZE) + biggest;
};

/** All the strength the House can put into attacks: its regiments wherever they are, and the pool that refills them. */
const strengthOnHand = (state: Pick<ClientState, "me" | "tiles" | "manpower">): number =>
  Math.floor(state.manpower) +
  ownFlagRegiments(state).reduce((sum, regiment) => sum + regiment.size, 0) +
  (clientRegiments()?.regiments ?? []).reduce((sum, regiment) => sum + (regiment.status === "TRAINING" ? REGIMENT_SIZE : regiment.size), 0);

/**
 * The sheet's one line: "Takes about 8 regiments · calls 2, trains 6 · at the flag in 3m 10s", "· 5 at a time" when the homes
 * hold no more, or "· enough for about 33 of 51 tiles" when the manpower runs out first.
 */
export const regionRegimentsLine = (state: ClientState, origin: Tile | undefined, costs: readonly RegionCost[]): string => {
  const need = regimentsForRegion(state, costs);
  const first = costs[0]?.tile;
  if (need <= 0 || !first) return "";
  const takes = `Takes about ${need} regiment${need === 1 ? "" : "s"}`;
  let left = strengthOnHand(state);
  let paid = 0;
  for (const { commit } of costs) {
    if (left < commit) break;
    left -= commit;
    paid += 1;
  }
  if (paid < costs.length) return `${takes} · enough for about ${paid} of ${costs.length} tiles`;
  const plan = regimentCallPlan(state, (origin && payingRegimentFlag(state, origin, need)) ?? origin ?? first, need);
  if (plan.missing > 0) {
    const price = plan.train.length > 0 ? ` · trains ${plan.train.length} for ${(plan.train.length * REGIMENT_SIZE).toLocaleString("en-US")} MP` : "";
    return `${takes} · ${need - plan.missing} at a time${price}`;
  }
  // "Takes about 8 regiments" has said what is counted.
  const line = regimentCallLine(plan).replace(/ regiments?\b/, "");
  return `${takes} · ${line.charAt(0).toLowerCase()}${line.slice(1)}`;
};

/**
 * One plain tile: what it takes off a regiment, or the regiment called or trained first. The sheet said "Spends 15 MP"
 * and Attack took 100, for the new flag's first regiment (six-player playtest 2026-12-29, pt-explorer).
 */
export const plainTileRegimentLine = (state: ClientState, origin: Tile | undefined, { tile, commit }: RegionCost): string => {
  const flag = origin && payingRegimentFlag(state, origin, 1);
  const takes = `Takes ${commit} off a regiment`;
  if (flag && (flag.muster?.amount ?? 0) >= commit) return takes;
  if (flag?.muster?.regiments?.length) return `${takes} · your flag has only ${Math.floor(flag.muster.amount)} left`;
  const plan = regimentCallPlan(state, flag ?? origin ?? tile, 1);
  // The gate under the button says that none can be had (plainAttackGate).
  if (plan.missing > 0) return takes;
  const line = regimentCallLine(plan);
  return `${takes} · ${line.charAt(0).toLowerCase()}${line.slice(1)}`;
};

/**
 * Holds Attack on plain tiles while no flag near has a regiment and none can be raised: the card said "Win 100%" with
 * Attack lit at 10 manpower, and that it took a regiment only in small print (six-player playtest round 18, pt-techtree).
 */
export const plainAttackGate = (state: ClientState, origin: Tile | undefined, target: Tile | undefined): EffortGoGate | undefined => {
  if (!flagsFillFromRegimentsOnly() || !target) return undefined;
  const flag = origin && payingRegimentFlag(state, origin, 1);
  if (flag?.muster?.regiments?.length) return undefined;
  const plan = regimentCallPlan(state, flag ?? origin ?? target, 1);
  return plan.missing > 0 ? { reason: `Needs a regiment${plan.shortOfManpower ? ` (${REGIMENT_SIZE} MP)` : ""}` } : undefined;
};

/**
 * Calls the regiments that stand ready, as far as the region takes them, as soon as it has a flag: 109 tiles "take about 17
 * regiments", and one went, the next called only once it was worn out (six-player playtest 2027-01-07, pt-warlord). Nothing
 * is trained for it. True once it has called, or has no one to call.
 */
export const callReadyForRegion = (state: ClientState, origin: Tile, costs: readonly RegionCost[], sendGameMessage: ((payload: unknown) => boolean) | undefined, nowMs: number): boolean => {
  const need = regimentsForRegion(state, costs);
  const flag = payingRegimentFlag(state, origin, need);
  if (!flag || regimentsAreUnpaid()) return false;
  callRegimentsToFlag(state, flag, need, sendGameMessage, nowMs, false);
  return true;
};

/**
 * Gets regiments for tiles no flag can pay for now. "coming": some are on their way, training or healing. "raise": no
 * flag stands near, but one could be filled. "none": nothing more can be raised.
 */
export const callRegimentsForRegion = (
  state: ClientState,
  origin: Tile,
  costs: readonly RegionCost[],
  sendGameMessage: ((payload: unknown) => boolean) | undefined,
  nowMs: number
): "coming" | "raise" | "none" => {
  if (regimentsAreUnpaid()) return "none";
  const need = regimentsForRegion(state, costs);
  const flag = payingRegimentFlag(state, origin, need);
  if (!flag) return regimentCallPlan(state, origin, 1).missing === 0 ? "raise" : "none";
  const plan = callRegimentsToFlag(state, flag, need, sendGameMessage, nowMs);
  if (plan.bound > 0 || (sendGameMessage && plan.call.length + plan.train.length > 0) || refillingFor(flag).length > 0) return "coming";
  const heals = state.manpower >= HEAL_STEP && (flag.muster?.regiments ?? []).some((regiment) => regiment.size < REGIMENT_SIZE);
  return heals ? "coming" : "none";
};
