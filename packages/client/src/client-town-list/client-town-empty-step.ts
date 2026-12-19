// The Towns screen's next step when you hold no town (Playtest Run 7, 18 Dec: strategist and oldphone sat at
// 0 towns with idle manpower, saw only "No towns yet" and quit). Towns are only ever acquired, never founded
// (docs/game-mechanics.md §2): Expand To a neutral town, or attack one the Insurgents hold. So the step is the
// cheapest of the nearest known towns, priced by the same waypoint planner the tile menu's Expand To uses
// (client-tile-action-neutral.ts), with a tap that opens that town's own menu; the server checks it again.
// A landless House has nothing to expand from: it gets the Redeploy card (client-landing-wait.ts), so the step
// just points there. With no town in sight, the nearest unexplored ground (tap it to Explore).
import { WORLD_HEIGHT, WORLD_WIDTH, tileKey } from "@border-empires/shared";
import type { ClientState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";
import { townIdentityForTile } from "../client-town-identity.js";
import { authoritativeIsInReach } from "../client-reach-authoritative/client-reach-authoritative.js";
import { planWaypoint } from "../client-waypoint-planner/client-waypoint-planner.js";
import { scanNextStepSources } from "../client-hud-v2/client-hud-v2-next-step-sources.js";

/** Nearest towns priced per scan: each is one A* over known ground, so the count stays small. */
export const EMPTY_TOWNS_PLAN_CANDIDATES = 4;

export type EmptyTownsStep =
  | {
      kind: "town";
      x: number;
      y: number;
      name: string;
      /** Held by the Insurgents: taking it is an attack, not an Expand To. */
      insurgent: boolean;
      manpower: number;
      gold: number;
      /** Manpower still missing at today's stock; 0 when affordable now. */
      manpowerShort: number;
    }
  | { kind: "redeploy" }
  | { kind: "explore"; x: number; y: number };

const isInsurgent = (ownerId: string | undefined): boolean => Boolean(ownerId?.startsWith("barbarian"));

const takeable = (tile: Tile): boolean =>
  !tile.fogged && tile.terrain === "LAND" && Boolean(townIdentityForTile(tile)) && (!tile.ownerId || isInsurgent(tile.ownerId));

const gap = (a: number, b: number, size: number): number => Math.min(Math.abs(a - b), size - Math.abs(a - b));

let cache: { key: string; step: EmptyTownsStep | undefined } | undefined;

export const resetEmptyTownsStepCacheForTests = (): void => {
  cache = undefined;
};

const findStep = (state: ClientState): EmptyTownsStep | undefined => {
  if (state.houseLandless === true) return { kind: "redeploy" };
  const home = state.homeTile;
  const distance = (t: { x: number; y: number }): number => (home ? gap(t.x, home.x, WORLD_WIDTH) + gap(t.y, home.y, WORLD_HEIGHT) : 0);
  const nearest = [...state.tiles.values()].filter(takeable).sort((a, b) => distance(a) - distance(b)).slice(0, EMPTY_TOWNS_PLAN_CANDIDATES);
  const keyFor = (x: number, y: number): string => tileKey(x, y);
  const isInReach = authoritativeIsInReach(state, keyFor);
  let best: Extract<EmptyTownsStep, { kind: "town" }> | undefined;
  for (const tile of nearest) {
    const plan = planWaypoint({ x: tile.x, y: tile.y }, { state, keyFor, isInReach });
    if (!plan.reachable) continue;
    if (best && (plan.totalManpower > best.manpower || (plan.totalManpower === best.manpower && plan.totalGold >= best.gold))) continue;
    best = {
      kind: "town",
      x: tile.x,
      y: tile.y,
      name: townIdentityForTile(tile)?.name ?? `Town ${tile.x}, ${tile.y}`,
      insurgent: isInsurgent(tile.ownerId),
      manpower: plan.totalManpower,
      gold: plan.totalGold,
      manpowerShort: 0
    };
  }
  if (best) return best;
  const explore = scanNextStepSources(state).explore;
  return explore ? { kind: "explore", x: explore.x, y: explore.y } : undefined;
};

/** The step for a player with no town, or undefined when there is nothing to point at. Cached per tiles revision. */
export const emptyTownsStep = (state: ClientState): EmptyTownsStep | undefined => {
  const key = `${state.me}|${state.tilesRevision}|${state.houseLandless === true}`;
  if (!cache || cache.key !== key) cache = { key, step: findStep(state) };
  const step = cache.step;
  // Affordability is read fresh: manpower refills without a tile changing.
  return step?.kind === "town" ? { ...step, manpowerShort: Math.max(0, Math.ceil(step.manpower - state.manpower)) } : step;
};

const esc = (value: string): string =>
  value.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char] ?? char);

const count = (value: number): string => Math.round(value).toLocaleString("en-US");

/** "Expand To · 25 MP · 4 coin", with what is still short. */
export const emptyTownsStepCost = (step: Extract<EmptyTownsStep, { kind: "town" }>): string => {
  const parts = [step.insurgent ? "Attack" : "Expand To", `${count(step.manpower)} MP`];
  if (step.gold > 0) parts.push(`${count(step.gold)} coin`);
  if (step.manpowerShort > 0) parts.push(`need ${count(step.manpowerShort)} more MP`);
  return parts.join(" · ");
};

/**
 * The empty state's markup. `attr` names the data attribute the screen's click handler reads for a tile to open
 * (the v2 Towns screen and the older Towns panel use their own).
 */
export const emptyTownsHtml = (step: EmptyTownsStep | undefined, attr: string, wrapClass: string): string => {
  if (!step) return `<div class="${wrapClass}">No towns yet</div>`;
  if (step.kind === "redeploy") return `<div class="${wrapClass}">No towns · No land left<br><small>Redeploy calls down a new AFC</small></div>`;
  const button = (key: string, title: string, sub: string): string =>
    `<button type="button" class="empty-towns-step" ${attr}="${key}"><b>${title}</b><small>${sub}</small></button>`;
  if (step.kind === "explore") {
    return `<div class="${wrapClass}">No towns · None in sight${button(`${step.x},${step.y}`, "Explore", "Find a town to take")}</div>`;
  }
  const title = step.insurgent ? `Retake ${esc(step.name)}` : `Take ${esc(step.name)}`;
  return `<div class="${wrapClass}">No towns yet${button(`${step.x},${step.y}`, title, esc(emptyTownsStepCost(step)))}</div>`;
};
