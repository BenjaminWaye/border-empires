// The odds of each place an army could be sent at, at the effort an attack opens with, so targets can be compared before
// one is picked. Jay asked for "the target list with Emberwick's weakest border tile on it, with odds" (six-player
// playtest 2027-01-01, pt-predator).
import { regimentEffortRatio } from "@border-empires/shared";
import { attackFloorForPlayer } from "../client-attack-commit/client-attack-floor.js";
import { marchPreviewBaseWinChance, requestMarchWinChancePreview } from "../client-march-win-chance-preview/client-march-win-chance-preview.js";
import { winChanceAtCommit } from "../client-queue-logic/client-attack-preview-logic.js";
import { campRegimentCommit, isRegimentCampTarget, regimentSizedAttackTarget } from "../client-regiments/client-regiments-attack-sheet.js";
import { regimentBattleWinChanceAt } from "../client-regiments/client-regiments-battle-odds.js";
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

/** The win chance at the opening effort; undefined with regiments off or until the server's odds arrive. */
export const targetOdds = (
  state: FloorState & { me: string } & Partial<Pick<ClientState, "attackPreviewCacheByKey">>, origin: Point, target: Point, nowMs: number
): number | undefined => {
  const key = `${target.x},${target.y}`;
  const tile = state.tiles?.get(key);
  if (!tile || !regimentSizedAttackTarget(state.me, tile)) return undefined;
  if (!isRegimentCampTarget(tile)) return regimentBattleWinChanceAt(key, NORMAL_RATIO);
  if (!state.attackPreviewCacheByKey) return undefined;
  const base = marchPreviewBaseWinChance({ attackPreviewCacheByKey: state.attackPreviewCacheByKey }, origin, target, (x, y) => `${x},${y}`, nowMs);
  return base === undefined ? undefined : campOddsAtNormal(state, tile, base);
};

/** "88%", or "" until it is known. */
export const targetOddsText = (...args: Parameters<typeof targetOdds>): string => {
  const odds = targetOdds(...args);
  return odds === undefined ? "" : `${Math.min(99, Math.max(1, Math.round(odds * 100)))}%`;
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
