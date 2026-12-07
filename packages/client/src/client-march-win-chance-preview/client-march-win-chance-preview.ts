import { terrainCombatFacts, type FrontierCombatSideBreakdown } from "@border-empires/shared";
import type { ClientState } from "../client-state/client-state.js";

// The March To sheet's server-side odds: an ATTACK_PREVIEW from the march
// origin to its target, flagged `march` so the gateway scores it although the
// two don't border. The client-only estimate (winChanceForTile with no
// modifiers) can't see either side's tech, weapons factories or missing war
// industry, so without this the arrow's label read e.g. 31% against a tile
// the tile menu -- which uses the server preview -- showed at 71%.
//
// Sent through sendGameMessage with no requestId, so the network handler
// caches the result under its plain `from->to` key like any other preview.

const MARCH_PREVIEW_REFRESH_MS = 5_000;

type Point = { x: number; y: number };

export const requestMarchWinChancePreview = (origin: Point, target: Point, sendGameMessage: (payload: unknown) => boolean): void => {
  // Only the target's hills term is known: the march's final launch tile (whose
  // river crossing the sim will count) isn't chosen until it gets there.
  const { hillsDefense } = terrainCombatFacts(origin, target);
  sendGameMessage({ type: "ATTACK_PREVIEW", fromX: origin.x, fromY: origin.y, toX: target.x, toY: target.y, march: true, hillsDefense });
};

/**
 * The cached server odds for this march: the base win chance (before
 * commit/shield scaling) and the defender breakdown it was scored with, or
 * undefined when none has arrived. Callers that show the server's odds take
 * the siege tag from the same `defender`, so the two never disagree.
 */
export type MarchServerOdds = { winChance: number; defender?: FrontierCombatSideBreakdown | undefined };

export const marchPreviewServerOdds = (
  state: Pick<ClientState, "attackPreviewCacheByKey">,
  origin: Point,
  target: Point,
  keyFor: (x: number, y: number) => string
): MarchServerOdds | undefined => {
  const preview = state.attackPreviewCacheByKey.get(`${keyFor(origin.x, origin.y)}->${keyFor(target.x, target.y)}`);
  return preview?.valid && typeof preview.winChance === "number" ? { winChance: preview.winChance, defender: preview.defender } : undefined;
};

/** The cached server win chance for this march (base, before commit/shield scaling), or undefined when none has arrived. */
export const marchPreviewBaseWinChance = (
  state: Pick<ClientState, "attackPreviewCacheByKey">,
  origin: Point,
  target: Point,
  keyFor: (x: number, y: number) => string
): number | undefined => marchPreviewServerOdds(state, origin, target, keyFor)?.winChance;

/**
 * Requests the march preview now and again whenever `poll` runs more than
 * MARCH_PREVIEW_REFRESH_MS after the last request, so a sheet left open keeps
 * scoring against current state. `poll` is meant for the sheet's own refresh tick.
 * `wayTiles` are the other enemy tiles the arrow labels: each gets its own
 * preview from the same origin, so its label carries the House's real modifiers
 * too instead of the modifier-less estimate (Android playtest 2026-12-07: a 37%
 * on the way while the real odds were far higher).
 */
export const createMarchWinChancePreviewPoller = (
  origin: Point,
  target: Point,
  sendGameMessage: (payload: unknown) => boolean,
  nowMs: () => number = () => Date.now(),
  wayTiles: () => readonly Point[] = () => []
): { poll: () => void } => {
  let lastRequestAt = Number.NEGATIVE_INFINITY;
  const poll = (): void => {
    const now = nowMs();
    if (now - lastRequestAt < MARCH_PREVIEW_REFRESH_MS) return;
    lastRequestAt = now;
    requestMarchWinChancePreview(origin, target, sendGameMessage);
    for (const tile of wayTiles()) {
      if (tile.x !== target.x || tile.y !== target.y) requestMarchWinChancePreview(origin, tile, sendGameMessage);
    }
  };
  return { poll };
};
