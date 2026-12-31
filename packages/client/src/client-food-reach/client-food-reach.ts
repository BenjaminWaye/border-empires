// What a Hydroworks or Ministry Hall on a town plot would reach (owner 2026-12-31: both go on town plots, and the
// farms must be in reach). The sim's own rule (resource-slot-view.ts): a Hydroworks gives each of your Hydrogardens
// and Hydrogarden Plots in range 2 FOOD slots, a Ministry Hall drops each of your towns' FOOD need by its tier step,
// each once however many buildings reach it. Ones still going up count: the figure is for when everything stands.
import { HYDROWORKS_HYDROGARDEN_FOOD_SLOT_BONUS, WORLD_HEIGHT, WORLD_WIDTH, ministryHallFoodSlotWaiver } from "@border-empires/shared";
import { HYDROWORKS_RADIUS, MINISTRY_HALL_RADIUS } from "@border-empires/game-domain";
import type { Tile } from "../client-types.js";

export type FoodReachType = "HYDROWORKS" | "MINISTRY_HALL";
export type FoodReachState = { tiles: ReadonlyMap<string, Tile>; me: string };
type Point = { x: number; y: number };

const RADIUS: Readonly<Record<FoodReachType, number>> = { HYDROWORKS: HYDROWORKS_RADIUS, MINISTRY_HALL: MINISTRY_HALL_RADIUS };
const GARDENS: ReadonlySet<string> = new Set(["HYDROGARDEN", "HYDROGARDEN_PLOT"]);

export const isFoodReachType = (type: string | undefined): type is FoodReachType => type === "HYDROWORKS" || type === "MINISTRY_HALL";

const within = (a: Point, b: Point, radius: number): boolean => {
  const dx = Math.abs(a.x - b.x);
  const dy = Math.abs(a.y - b.y);
  return Math.max(Math.min(dx, WORLD_WIDTH - dx), Math.min(dy, WORLD_HEIGHT - dy)) <= radius;
};

const pointOf = (key: string): Point => {
  const [x, y] = key.split(",").map(Number) as [number, number];
  return { x, y };
};

/** What still waits for a `type`: your gardens or towns no standing one reaches, and the FOOD each would give. */
const waiting = (state: FoodReachState, type: FoodReachType): Array<{ key: string; at: Point; food: number }> => {
  const standing: Point[] = [];
  const targets: Array<{ key: string; at: Point; food: number }> = [];
  for (const [key, tile] of state.tiles) {
    if (tile.ownerId !== state.me || tile.ownershipState !== "SETTLED") continue;
    const structure = tile.economicStructure;
    const works = structure?.ownerId === state.me && (structure.status === "active" || structure.status === "under_construction") ? structure.type : undefined;
    if (works === type) standing.push(tile);
    if (type === "HYDROWORKS" && works && GARDENS.has(works)) targets.push({ key, at: tile, food: HYDROWORKS_HYDROGARDEN_FOOD_SLOT_BONUS });
    const saved = type === "MINISTRY_HALL" ? ministryHallFoodSlotWaiver(tile.town?.populationTier) : 0;
    if (saved > 0) targets.push({ key, at: tile, food: saved });
  }
  return targets.filter(({ at }) => !standing.some((site) => within(site, at, RADIUS[type])));
};

/** For each plot, the FOOD one there would give and the tiles it would reach. One pass over the known tiles. */
export const foodReachOn = (state: FoodReachState, type: FoodReachType, plots: readonly string[]): Array<{ key: string; food: number; reached: string[] }> => {
  const targets = waiting(state, type);
  return plots.map((key) => {
    const inReach = targets.filter(({ at }) => within(pointOf(key), at, RADIUS[type]));
    return { key, food: inReach.reduce((sum, { food }) => sum + food, 0), reached: inReach.map((target) => target.key) };
  });
};

/** The plot that gives most FOOD; the first when all are equal. */
export const bestFoodReachPlot = (state: FoodReachState, type: FoodReachType, plots: readonly Tile[]): Tile | undefined => {
  const worth = foodReachOn(state, type, plots.map((plot) => `${plot.x},${plot.y}`));
  let best = 0;
  for (let i = 1; i < worth.length; i += 1) if (worth[i]!.food > worth[best]!.food) best = i;
  return plots[best];
};

const NOTHING_IN_REACH: Readonly<Record<FoodReachType, string>> = { HYDROWORKS: "No Hydrogarden in reach", MINISTRY_HALL: "No City or bigger in reach" };

/** The bar's line: "+6 food · 3 Hydrogardens in reach". */
export const foodReachText = (type: FoodReachType, reach: { food: number; reached: readonly string[] }): string => {
  const many = reach.reached.length;
  if (many === 0) return NOTHING_IN_REACH[type];
  const what = type === "HYDROWORKS" ? `Hydrogarden${many === 1 ? "" : "s"}` : `town${many === 1 ? "" : "s"}`;
  return `+${reach.food} food · ${many} ${what} in reach`;
};
