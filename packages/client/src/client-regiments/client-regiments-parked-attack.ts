// A manual attack waiting on its flag, with regiments on (six-player playtest 2026-12-29: "Attack sends nobody"). The
// flag only ever held what the player had called there by hand, so an attack from an empty flag waited five minutes
// and was dropped. Now the attack calls the regiments its target takes, trains the rest, waits until all of them have
// arrived, and asks again when the odds have fallen meanwhile.
// It lives in the page like every parked attack: a reload drops it. A march is the order that survives leaving.
import { REGIMENT_SIZE } from "@border-empires/shared";
import { attackCommitForTarget, setAttackCommit } from "../client-attack-commit/client-attack-commit.js";
import { attackOddsAtCommit } from "../client-attack-odds/client-attack-odds.js";
import { attackSyncLog } from "../client-debug/client-debug.js";
import { isEffortConfirmSheetOpen, showEffortConfirmSheet } from "../client-effort-confirm-sheet/client-effort-confirm-sheet.js";
import { holdUnfundedPendingMusterAttack } from "../client-muster-attack-gate/client-muster-attack-gate.js";
import type { ClientState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";
import { isRegimentCampTarget, regimentBattleAt, regimentSizedAttackTarget } from "./client-regiments-attack-sheet.js";
import { regimentCallPlan } from "./client-regiments-call-plan.js";
import { flagsFillFromRegimentsOnly } from "./client-regiments-flag-note.js";
import { regimentsAreUnpaid } from "./client-regiments-state.js";

type ParkedAttack = ClientState["pendingMusterAttacks"][number];
type Deps = Parameters<typeof holdUnfundedPendingMusterAttack>[3];

/** The server answers a call with a REGIMENTS push well within this; asking sooner would order the same ones twice. */
export const CALL_RETRY_MS = 5_000;
/** How long an attack waits for the odds of a battle it hasn't sized yet, before it goes by the garrison alone. */
export const ODDS_WAIT_MS = 10_000;
/** The odds may fall this much while the regiments come before the player is asked again. */
export const ODDS_DROP = 0.1;

/** When each flag last called regiments. Bounded: entries past the retry time go on every call. */
const calledAt = new Map<string, number>();

const callRegiments = (state: ClientState, entry: ParkedAttack, required: number, deps: Deps, nowMs: number): void => {
  const flag = state.tiles.get(entry.musterTileKey);
  if (flag?.muster?.ownerId !== state.me || regimentsAreUnpaid()) return;
  const plan = regimentCallPlan(state, flag, Math.ceil(required / REGIMENT_SIZE));
  if (plan.bound > 0) {
    // Regiments on their way are progress: the give-up timer and the chosen effort start over.
    entry.progressAt = nowMs;
    const commit = attackCommitForTarget(state, entry.targetX, entry.targetY, nowMs);
    if (commit !== undefined) setAttackCommit(state, entry.targetX, entry.targetY, commit, nowMs);
  }
  if (plan.call.length === 0 && plan.train.length === 0) return;
  for (const [key, at] of calledAt) if (nowMs - at >= CALL_RETRY_MS) calledAt.delete(key);
  if (calledAt.has(entry.musterTileKey)) return;
  calledAt.set(entry.musterTileKey, nowMs);
  for (const regiment of plan.call) deps.sendGameMessage?.({ type: "SEND_REGIMENT", regimentId: regiment.id, x: flag.x, y: flag.y });
  for (const home of plan.train) deps.sendGameMessage?.({ type: "TRAIN_REGIMENT", x: home.x, y: home.y, flagX: flag.x, flagY: flag.y });
  attackSyncLog("parked-attack-called-regiments", { flag: entry.musterTileKey, need: plan.need, here: plan.here, called: plan.call.length, trained: plan.train.length, missing: plan.missing });
};

const oddsNow = (state: ClientState, entry: ParkedAttack, target: Tile): number | undefined =>
  attackOddsAtCommit(state, target, attackCommitForTarget(state, entry.targetX, entry.targetY), {
    keyFor: (x, y) => `${x},${y}`,
    pickOriginForTarget: () => state.tiles.get(`${entry.fromX},${entry.fromY}`)
  });

const percent = (chance: number): string => `${Math.round(chance * 100)}%`;

/** Asks before attacking on worse odds than the player chose; false when no sheet can be shown. */
const askAboutOdds = (state: ClientState, entry: ParkedAttack, was: number, odds: number, deps: Deps): boolean => {
  const handle = showEffortConfirmSheet({
    title: `Attack (${entry.targetX}, ${entry.targetY})`,
    subtitle: `Odds fell from ${percent(was)} to ${percent(odds)}`,
    floor: 1,
    cap: 1,
    mode: "none",
    confirmLabel: "Attack",
    onConfirm: () => {
      entry.launchOdds = odds;
      delete entry.askingOdds;
    },
    onCancel: () => {
      state.pendingMusterAttacks = state.pendingMusterAttacks.filter((other) => other !== entry);
      deps.pushFeed(`Attack on (${entry.targetX}, ${entry.targetY}) called off`, "combat", "info");
    }
  });
  entry.askingOdds = handle !== undefined;
  return handle !== undefined;
};

/** True while the attack holds: the battle's size isn't known yet, or the player is asked about worse odds. */
const holdsForOdds = (state: ClientState, entry: ParkedAttack, target: Tile, deps: Deps, nowMs: number): boolean => {
  if (!regimentSizedAttackTarget(state.me, target)) return false;
  if (!isRegimentCampTarget(target) && !regimentBattleAt(state.me, target) && nowMs - (entry.queuedAt ?? 0) < ODDS_WAIT_MS) return true;
  if (entry.askingOdds) {
    entry.progressAt = nowMs;
    return true;
  }
  const odds = oddsNow(state, entry, target);
  const was = entry.launchOdds;
  if (odds === undefined || was === undefined || was - odds <= ODDS_DROP) return false;
  // Another sheet is open: ask once it closes.
  return isEffortConfirmSheetOpen() || askAboutOdds(state, entry, was, odds, deps);
};

/** What a parked attack does now: go, keep waiting, or give up. */
export const parkedAttackStep = (
  state: ClientState,
  entry: ParkedAttack,
  attack: { target: Tile; funded: boolean; required: number },
  deps: Deps,
  nowMs = Date.now()
): "launch" | "wait" | "drop" => {
  const inRegiments = flagsFillFromRegimentsOnly();
  // The odds the player launched on: the first ones known after the order.
  if (inRegiments && entry.launchOdds === undefined) {
    const odds = oddsNow(state, entry, attack.target);
    if (odds !== undefined) entry.launchOdds = odds;
  }
  if (attack.funded) return inRegiments && holdsForOdds(state, entry, attack.target, deps, nowMs) ? "wait" : "launch";
  if (inRegiments) callRegiments(state, entry, attack.required, deps, nowMs);
  return holdUnfundedPendingMusterAttack(state, entry, attack.required, deps) ? "drop" : "wait";
};

/** What the feed says when a parked attack gives up after five minutes without progress. */
export const stalledAttackText = (entry: { targetX: number; targetY: number }): string =>
  `Attack on (${entry.targetX}, ${entry.targetY}) ${flagsFillFromRegimentsOnly() ? "got no regiments" : "stopped staging manpower"} — cancelled after 5 minutes without progress. Try again.`;

/** Test seam. */
export const resetParkedAttackCalls = (): void => calledAt.clear();
