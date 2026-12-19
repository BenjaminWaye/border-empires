// Worldbreaker Shot targeting state: arming the ranked list, stepping through it, and the
// pick-then-fire tap. The card that shows it is client-hud/client-hud-targeting-overlay.ts.
import { WORLD_HEIGHT, WORLD_WIDTH } from "@border-empires/shared";
import type { ClientState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";
import { rankWorldbreakerTargets } from "./client-worldbreaker-targets.js";

type TargetingState = Pick<ClientState, "tiles" | "me" | "selected" | "crystalTargeting">;

type ArmDeps = {
  keyFor: (x: number, y: number) => string;
  wrapX: (x: number) => number;
  wrapY: (y: number) => number;
  isTileOwnedByAlly: (tile: Tile) => boolean;
  activeTruceWithPlayer: (playerId?: string | null) => unknown;
};

/** Ranks the valid targets and picks the best. False when nothing scores (the first valid tile is picked instead). */
export const armWorldbreakerRanking = (state: TargetingState, deps: ArmDeps): boolean => {
  const ranked = rankWorldbreakerTargets(state.crystalTargeting.validTargets, {
    tiles: state.tiles, me: state.me, keyFor: deps.keyFor, wrapX: deps.wrapX, wrapY: deps.wrapY,
    isFriendlyTile: (tile) => deps.isTileOwnedByAlly(tile) || Boolean(deps.activeTruceWithPlayer(tile.ownerId)), worldWidth: WORLD_WIDTH, worldHeight: WORLD_HEIGHT
  });
  state.crystalTargeting.ranked = ranked;
  state.crystalTargeting.rankIndex = 0;
  state.crystalTargeting.tapPickedKey = undefined;
  const best = ranked[0];
  if (!best) return false;
  state.selected = { x: best.x, y: best.y };
  state.crystalTargeting.focusPending = true;
  return true;
};

/** Prev/Next on the card: wraps around the ranked list, picks that target and asks for the camera to frame it. */
export const stepWorldbreakerTarget = (state: Pick<ClientState, "selected" | "crystalTargeting">, step: 1 | -1): void => {
  const { ranked } = state.crystalTargeting;
  if (ranked.length === 0) return;
  const index = (state.crystalTargeting.rankIndex + step + ranked.length) % ranked.length;
  const target = ranked[index];
  if (!target) return;
  state.crystalTargeting.rankIndex = index;
  state.crystalTargeting.tapPickedKey = undefined;
  state.selected = { x: target.x, y: target.y };
  state.crystalTargeting.focusPending = true;
};

/**
 * A map tap while the shot is armed (state.selected already moved to the tapped tile). Returns true when
 * the tap only picked the target; false when it is a second tap on a tile an earlier tap picked, which
 * fires. A target picked for you (arming, Prev/Next) needs a tap of its own first: tapping the framed
 * target to look at it must never spend the 24h shot.
 */
export const pickWorldbreakerTarget = (state: Pick<ClientState, "crystalTargeting">, tappedKey: string): boolean => {
  if (state.crystalTargeting.tapPickedKey === tappedKey) return false;
  state.crystalTargeting.tapPickedKey = tappedKey;
  const rankedIndex = state.crystalTargeting.ranked.findIndex((t) => t.key === tappedKey);
  if (rankedIndex >= 0) state.crystalTargeting.rankIndex = rankedIndex;
  return true;
};
