// The odds of each place an army could be sent at, at the effort an attack opens with, so targets can be compared before
// one is picked. Jay asked for "the target list with Emberwick's weakest border tile on it, with odds" (six-player
// playtest 2027-01-01, pt-predator). For the army that can really be had: "76%" stood beside a flag of two, for four.
import { regimentEffortRatio } from "@border-empires/shared";
import { attackFloorForPlayer } from "../client-attack-commit/client-attack-floor.js";
import { marchPreviewBaseWinChance, requestMarchWinChancePreview } from "../client-march-win-chance-preview/client-march-win-chance-preview.js";
import { winChanceAtCommit } from "../client-queue-logic/client-attack-preview-logic.js";
import { campRegimentCommit, isRegimentCampTarget, regimentSizedAttackTarget } from "../client-regiments/client-regiments-attack-sheet.js";
import { regimentBattleWinChanceAt } from "../client-regiments/client-regiments-battle-odds.js";
import { regimentEffortRatioFor } from "../client-muster-advance-effort/client-muster-advance-effort.js";
import { regimentMarchCall } from "../client-regiments/client-regiments-attack-need.js";
import type { RegimentCallState } from "../client-regiments/client-regiments-call-plan.js";
import { openingMarchPreset, shortHanded } from "../client-regiments/client-regiments-march-short.js";
import { flagsFillFromRegimentsOnly } from "../client-regiments/client-regiments-flag-note.js";
import type { ClientState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";

type Point = { x: number; y: number };
type FloorState = { domainIds?: readonly string[]; tiles?: ReadonlyMap<string, Tile> };

/** The effort an attack opens at. */
export const NORMAL_RATIO = regimentEffortRatio(undefined);
/** Below MARCH_PREVIEW_MAX_AGE_MS, so a list left open never loses its odds. */
const REFRESH_MS = 15_000;

/** A camp's odds at the opening effort: its preview is for the least force that may attack, and each regiment lifts it. */
export const campOddsAtNormal = (state: FloorState, tile: Tile, base: number): number =>
  winChanceAtCommit(state, tile, base, campRegimentCommit(attackFloorForPlayer(state, tile), NORMAL_RATIO));

/** The win chance as the march card would open on it, and the regiments that takes; undefined until the server's odds arrive. */
export const targetOdds = (
  state: RegimentCallState & Pick<FloorState, "domainIds"> & Partial<Pick<ClientState, "attackPreviewCacheByKey">>, origin: Point, target: Point, nowMs: number
): { winChance: number; regiments: number } | undefined => {
  const key = `${target.x},${target.y}`;
  const tile = state.tiles.get(key);
  if (!tile || !regimentSizedAttackTarget(state.me, tile)) return undefined;
  const floor = attackFloorForPlayer(state, tile);
  const callAt = (ratio: number) => regimentMarchCall(state, origin, target, ratio, floor, (x, y) => `${x},${y}`);
  const ratio = regimentEffortRatioFor(openingMarchPreset(key, callAt));
  const plan = callAt(ratio);
  if (!plan) return undefined;
  if (!isRegimentCampTarget(tile)) {
    const short = shortHanded(key, plan);
    if (short) return { winChance: short.winChance, regiments: short.count };
    const winChance = regimentBattleWinChanceAt(key, ratio);
    return winChance === undefined ? undefined : { winChance, regiments: plan.need };
  }
  if (!state.attackPreviewCacheByKey) return undefined;
  const base = marchPreviewBaseWinChance({ attackPreviewCacheByKey: state.attackPreviewCacheByKey }, origin, target, (x, y) => `${x},${y}`, nowMs);
  return base === undefined ? undefined : { winChance: winChanceAtCommit(state, tile, base, campRegimentCommit(floor, ratio)), regiments: plan.need };
};

/** "47% with 3", or "" until it is known. */
export const targetOddsText = (...args: Parameters<typeof targetOdds>): string => {
  const odds = targetOdds(...args);
  return odds === undefined ? "" : `${Math.min(99, Math.max(1, Math.round(odds.winChance * 100)))}% with ${odds.regiments}`;
};

let asked: { key: string; at: number } | undefined;

/** Asks for the listed targets' odds, again every REFRESH_MS while the list is up. */
export const requestTargetOdds = (origin: Point, targets: readonly Point[], send: (payload: unknown) => boolean, nowMs: number): void => {
  if (targets.length === 0 || !flagsFillFromRegimentsOnly()) return;
  const key = `${origin.x},${origin.y}>${targets.map((t) => `${t.x},${t.y}`).join("|")}`;
  if (asked?.key === key && nowMs - asked.at < REFRESH_MS) return;
  asked = { key, at: nowMs };
  for (const target of targets) requestMarchWinChancePreview(origin, target, send);
};

/** Test seam. */
export const resetTargetOddsForTest = (): void => {
  asked = undefined;
};
