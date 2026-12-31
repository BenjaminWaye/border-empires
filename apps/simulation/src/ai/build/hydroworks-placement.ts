// Hydroworks and Ministry Hall placement gate for the AI economic build planner.
//
// A Hydroworks adds HYDROWORKS_HYDROGARDEN_FOOD_SLOT_BONUS FOOD slots to each
// of its owner's Hydrogardens within HYDROWORKS_RADIUS — once per garden, no
// matter how many Hydroworks reach it (resource-slot-view.ts,
// withinRadiusOfAnyKey). The planner used to score Hydroworks on FOOD need
// alone and drop it on any plain settled tile (it goes on town plots since 2026-12-31): on staging season-41, 33 of the
// 34 AI Hydroworks boosted no garden that another Hydroworks didn't already
// boost, and 16 had no garden in range at all.
//
// A Ministry Hall works the same way for towns of City size and up, so on town
// plots (2026-12-31) it is gated too, or every town would give one a plot.
//
// Built lazily, only when either candidate is actually being weighed:
// one pass over owned tiles, then O(unserved targets) per candidate town.
import { WORLD_HEIGHT, WORLD_WIDTH, ministryHallFoodSlotWaiver, type PopulationTier } from "@border-empires/shared";
import { HYDROWORKS_RADIUS, MINISTRY_HALL_RADIUS } from "@border-empires/game-domain";

type Point = { x: number; y: number };
type HydroTile = Point & {
  ownerId?: string | undefined;
  economicStructure?: { ownerId?: string | undefined; type?: string | undefined; status?: string | undefined } | null | undefined;
  town?: { populationTier?: PopulationTier | undefined } | null | undefined;
};

const wrappedChebyshev = (a: Point, b: Point): number => {
  const dx = Math.abs(a.x - b.x);
  const dy = Math.abs(a.y - b.y);
  return Math.max(Math.min(dx, WORLD_WIDTH - dx), Math.min(dy, WORLD_HEIGHT - dy));
};

// Gardens/works that count: running, or already being built.
const counts = (status: string | undefined): boolean => status === "active" || status === "under_construction";

export type FoodReachType = "HYDROWORKS" | "MINISTRY_HALL";
const RADIUS: Readonly<Record<FoodReachType, number>> = { HYDROWORKS: HYDROWORKS_RADIUS, MINISTRY_HALL: MINISTRY_HALL_RADIUS };

/** This player's Hydrogardens and bigger towns that no existing or pending Hydroworks / Ministry Hall reaches yet. */
export const unservedFoodTargets = (playerId: string, ownedTiles: readonly HydroTile[]): Record<FoodReachType, Point[]> => {
  const targets: Record<FoodReachType, Point[]> = { HYDROWORKS: [], MINISTRY_HALL: [] };
  const standing: Record<FoodReachType, Point[]> = { HYDROWORKS: [], MINISTRY_HALL: [] };
  for (const tile of ownedTiles) {
    if (ministryHallFoodSlotWaiver(tile.town?.populationTier) > 0) targets.MINISTRY_HALL.push(tile);
    const structure = tile.economicStructure;
    if (!structure || structure.ownerId !== playerId) continue;
    if ((structure.type === "HYDROGARDEN" || structure.type === "HYDROGARDEN_PLOT") && counts(structure.status)) targets.HYDROWORKS.push(tile);
    // Any standing one, switched off included: switching it back on beats
    // building a duplicate next to it.
    else if ((structure.type === "HYDROWORKS" || structure.type === "MINISTRY_HALL") && structure.status !== "removing") standing[structure.type].push(tile);
  }
  const unserved = (type: FoodReachType): Point[] =>
    targets[type].filter((target) => !standing[type].some((site) => wrappedChebyshev(target, site) <= RADIUS[type]));
  return { HYDROWORKS: unserved("HYDROWORKS"), MINISTRY_HALL: unserved("MINISTRY_HALL") };
};

/** How far from the town its outermost plots lie; the server picks which one the building goes on. */
const TOWN_PLOT_MARGIN = 2;

/** True when a `type` on any of `town`'s plots would serve at least one target no other one does. */
export const townServesFoodTarget = (type: FoodReachType, town: Point, unserved: Readonly<Record<FoodReachType, readonly Point[]>>): boolean =>
  unserved[type].some((target) => wrappedChebyshev(town, target) <= RADIUS[type] - TOWN_PLOT_MARGIN);
