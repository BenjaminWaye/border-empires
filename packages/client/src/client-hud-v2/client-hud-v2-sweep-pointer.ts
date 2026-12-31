// A commissioned Augury Office leads to its Survey Sweep. The sweep is offered only on your own Aether Tower's Aether
// list, so players paid for it and never found it (fast playtest runs 16 and 17, pt-techtree).
import { playerHasAbilityTech } from "@border-empires/game-domain";
import type { ClientState } from "../client-state/client-state.js";

type Point = { x: number; y: number };

/** The active Aether Tower to sweep from, nearest the camera; undefined without the Manifest or a tower. */
export const sweepTower = (state: Pick<ClientState, "tiles" | "me" | "techIds" | "camX" | "camY">): Point | undefined => {
  if (!playerHasAbilityTech(state.techIds, "survey_sweep")) return undefined;
  let best: Point | undefined;
  let bestAway = Infinity;
  for (const tile of state.tiles.values()) {
    if (tile.observatory?.ownerId !== state.me || tile.observatory.status !== "active") continue;
    const away = Math.hypot(tile.x - state.camX, tile.y - state.camY);
    if (away < bestAway) [best, bestAway] = [{ x: tile.x, y: tile.y }, away];
  }
  return best;
};

export const sweepPointerHtml = (at: Point): string =>
  `<button type="button" class="v2s-btn v2s-btn-primary" data-v2-sweep-x="${at.x}" data-v2-sweep-y="${at.y}">Survey Sweep ›</button>`;

/** The pointer's tap: `go` to its tower. True when `target` was one. */
export const sweepPointerClick = (target: Element, go: (x: number, y: number) => void): boolean => {
  const el = target.closest<HTMLElement>("[data-v2-sweep-x]");
  if (!el) return false;
  go(Number(el.dataset.v2SweepX), Number(el.dataset.v2SweepY));
  return true;
};
