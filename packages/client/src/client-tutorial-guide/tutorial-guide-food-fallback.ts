// What the guide's food steps ask for ("foothold-take-food", "build-food-slot"), in one fixed order. Each ask
// is made at most once and every mark is checked (tutorial-guide-food-marks.ts), so the steps can't loop:
//
//   1. Grain or fish in reach: Garrison it, or Expand To it (or wait while that is under way).
//   2. An open plot in reach by a garrisoned town: Build Farm Plot (manpower, no coin). Wait while it goes up.
//   3. One drone flight toward unexplored ground (tutorial-guide-food-explore.ts remembers it across reloads).
//   4. Otherwise the step finishes with one line, "No food land yet: Farm Plots will feed your town".
//      It never asks for another flight or a Relay Beacon.
//
// Three playtest rounds hit a different loop each time (round 2: the drone mark on open sea, PR #3091;
// round 3: "build a Relay Beacon" after beacons stood, PR #3105; round 4: "Explore and Go" three times in a
// row, the flight cap lost on every reload). Each fix patched one branch of an open-ended ask. The order
// above ends: every step reaches a state that is done, or waits on something already under way.

import { recordClientDebugEvent } from "../client-debug/client-debug.js";
import { exploreHighlight, needsTownForBuild } from "./tutorial-guide-foothold-copy.js";
import { guideFoodStepSeen, isGuideFoodStepId, noteGuideFoodStep, type GuideFoodExploreState, type GuideFoodExploreStatus, type GuideFoodStepId } from "./tutorial-guide-food-explore.js";
import { farmPlotWhy } from "./tutorial-guide-farm-plot.js";
import type { GuideFoodMarkAction } from "./tutorial-guide-food-marks.js";
import type { GuideInput } from "./tutorial-guide-input-types.js";

export type GuideFoodStepAction = "pending" | "garrison" | "expand" | "plot" | "plotUnderway" | "explore" | "scouting" | "exhausted";

type Point = { x: number; y: number };
type Copy = { title: string; why: string };

/** The one line a food step ends on when nothing is left to ask for. */
export const GUIDE_FOOD_EXHAUSTED_NOTE = "No food land yet: Farm Plots will feed your town";

const FOOD_COPY: Record<GuideFoodStepAction, Copy> = {
  pending: { title: "Taking the marked food tile...", why: "Your troops are on their way." },
  garrison: { title: "Tap a marked food tile, then Garrison", why: "Food only counts once garrisoned. Fish counts double." },
  expand: { title: "Tap a marked food tile, then Expand To", why: "Expand To takes the land on the way to it." },
  plot: { title: "Tap the marked plot by your town, then Build Farm Plot", why: "A Farm Plot adds a food slot. It costs manpower, not coin." },
  plotUnderway: { title: "Your Farm Plot is going up: wait for it to finish", why: "Its food slot frees up when it's built." },
  explore: { title: "No food nearby: tap the marked ground, then Explore and Go", why: "Your drone shows the grain and fish it flies over." },
  scouting: { title: "Your drone is flying: wait for its report", why: "Grain and fish it finds stay on your map." },
  exhausted: { title: GUIDE_FOOD_EXHAUSTED_NOTE, why: "Garrison a town, then build Farm Plots by it with manpower." }
};

const validMarks = (input: GuideInput, action: GuideFoodMarkAction, marks: ReadonlyArray<Point>): Point[] =>
  marks.filter((at) => input.foodMarkValid?.(action, at) ?? true);

const plotSite = (input: GuideInput): Point | undefined => {
  const site = input.farmPlot?.().site;
  return site && validMarks(input, "plot", [site]).length > 0 ? site : undefined;
};

const exploreStatus = (input: GuideInput, stepId: GuideFoodStepId): GuideFoodExploreStatus => input.foodExplore?.(stepId) ?? "unseen";

/**
 * Nothing left to ask for, on a step the player has had on the card. A step not reached yet never ends early:
 * evaluateGuide checks every step's isDone each frame, and a brief "no drone" (AFC landing) would tick it unseen.
 */
const endedWithNothingLeft = (input: GuideInput, stepId: GuideFoodStepId): boolean =>
  exploreStatus(input, stepId) !== "unseen" && guideFoodStepAction(input, stepId) === "exhausted";

/** The food step's current ask, first match in the fallback order. */
export const guideFoodStepAction = (input: GuideInput, stepId: GuideFoodStepId): GuideFoodStepAction => {
  const food = input.footholdTargets.food;
  if (validMarks(input, "pending", food.pending).length > 0) return "pending";
  if (validMarks(input, "garrison", food.garrison).length > 0) return "garrison";
  if (validMarks(input, "expand", food.expand).length > 0) return "expand";
  if (input.farmPlot?.().underway) return "plotUnderway";
  if (plotSite(input)) return "plot";
  const explore = exploreStatus(input, stepId);
  if (explore === "flying") return "scouting";
  if (explore === "unused" || explore === "unseen") {
    // A flight already in the air (sent before this step came up) may report food: wait for it.
    if (input.scout === "out") return "scouting";
    if (input.scout === "ready" && !input.nothingToExplore()) return "explore";
  }
  return "exhausted";
};

/** The step's marks: only tiles where the action it names is on offer now. */
export const guideFoodStepHighlights = (input: GuideInput, stepId: GuideFoodStepId): ReadonlyArray<Point> => {
  const action = guideFoodStepAction(input, stepId);
  const food = input.footholdTargets.food;
  switch (action) {
    case "pending":
    case "garrison":
    case "expand":
      return validMarks(input, action, food[action]);
    case "plot": {
      const site = plotSite(input);
      return site ? [site] : [];
    }
    case "explore":
      return validMarks(input, "explore", exploreHighlight(input));
    default:
      return [];
  }
};

// ---- "foothold-take-food" ----

const FOOD_IN_HAND: ReadonlySet<GuideFoodStepAction> = new Set(["pending", "garrison", "expand"]);

export const footholdFoodTitle = (input: GuideInput): string => {
  const action = guideFoodStepAction(input, "foothold-take-food");
  const progress = FOOD_IN_HAND.has(action) ? ` (${input.checklist.foodSlotsClaimed}/${input.checklist.foodSlotsTarget} slots)` : "";
  return FOOD_COPY[action].title + progress;
};

export const footholdFoodWhy = (input: GuideInput): string => {
  const action = guideFoodStepAction(input, "foothold-take-food");
  return action === "plot" ? farmPlotWhy(input, FOOD_COPY.plot.why) : FOOD_COPY[action].why;
};

/**
 * False while the step would ask for a Farm Plot though a Relay Beacon, the next step, would bring known grain or
 * fish into reach: garrisoning that costs a fraction of the plot's manpower for the same slot (fast playtest run 4,
 * pt-grandparent: 300 manpower, then 20). The step comes back once the beacon stands, so it can't loop.
 */
export const footholdFoodAvailable = (input: GuideInput): boolean =>
  input.ownsRelayBeacon || input.footholdTargets.food.outOfReach === 0 || !input.beaconSite() || guideFoodStepAction(input, "foothold-take-food") !== "plot";

/** Food garrisoned, a Farm Plot standing or going up, or nothing left to ask for: never a loop. */
export const footholdFoodDone = (input: GuideInput): boolean => {
  if (input.checklist.foodExpanded) return true;
  const plot = input.farmPlot?.();
  if (plot?.underway || plot?.built) return true;
  return endedWithNothingLeft(input, "foothold-take-food");
};

// ---- "build-food-slot" ----

const FARM_PLOT_HINT = " No food nearby? Build a Farm Plot by your town with manpower.";

export const foodSlotTitle = (input: GuideInput): string => `A Manufactory needs a free food slot. ${FOOD_COPY[guideFoodStepAction(input, "build-food-slot")].title}`;

export const foodSlotWhy = (input: GuideInput): string => {
  const action = guideFoodStepAction(input, "build-food-slot");
  const hint = (action === "explore" || action === "scouting") && !needsTownForBuild(input) ? FARM_PLOT_HINT : "";
  return `All your food slots are in use. ${FOOD_COPY[action].why}${hint}`;
};

/** Only once the step has been up (the Manufactory commissioned): evaluated earlier, it would tick a step not yet reached. */
export const foodSlotExhausted = (input: GuideInput): boolean => input.manufactoryResearched && endedWithNothingLeft(input, "build-food-slot");

// ---- Fallback telemetry ----

const FALLBACK_ACTIONS: ReadonlySet<GuideFoodStepAction> = new Set(["plot", "explore", "exhausted"]);
const fallbackCounts = new Map<string, number>();
const lastAction = new Map<GuideFoodStepId, GuideFoodStepAction>();

/**
 * Each guide frame with a food step on the card: when its ask changes to a fallback (Farm Plot, the one
 * flight, or the end line), counts it and records a client debug event (scope "tutorial-guide").
 */
export const noteGuideFoodFallback = (stepId: GuideFoodStepId, action: GuideFoodStepAction): void => {
  if (lastAction.get(stepId) === action) return;
  const previous = lastAction.get(stepId);
  lastAction.set(stepId, action);
  if (!FALLBACK_ACTIONS.has(action)) return;
  const key = `${stepId}:${action}`;
  fallbackCounts.set(key, (fallbackCounts.get(key) ?? 0) + 1);
  recordClientDebugEvent("info", "tutorial-guide", "food_step_fallback", { stepId, action, from: previous ?? null, count: fallbackCounts.get(key) });
};

/**
 * Each guide frame, after evaluateGuide: remembers the shown food step's flight, counts its fallbacks, and returns
 * GUIDE_FOOD_EXHAUSTED_NOTE when a food step the player has had on the card (this page or before a reload) just ended
 * with nothing left to ask for, so the next card can say so in one line.
 */
export const syncGuideFoodStep = (state: GuideFoodExploreState, input: GuideInput, shownStepId: string | undefined, newlyCompleted: readonly string[]): string | undefined => {
  noteGuideFoodStep(state, shownStepId);
  if (isGuideFoodStepId(shownStepId)) noteGuideFoodFallback(shownStepId, guideFoodStepAction(input, shownStepId));
  const ended = newlyCompleted.find(
    (id) => isGuideFoodStepId(id) && guideFoodStepSeen(state.authEmail, state.me, id) && guideFoodStepAction(input, id) === "exhausted"
  );
  if (!isGuideFoodStepId(ended)) return undefined;
  noteGuideFoodFallback(ended, "exhausted");
  return GUIDE_FOOD_EXHAUSTED_NOTE;
};

/** Fallbacks taken this page, by "stepId:action". */
export const guideFoodFallbackCounts = (): ReadonlyMap<string, number> => new Map(fallbackCounts);

export const resetGuideFoodFallbackForTests = (): void => {
  fallbackCounts.clear();
  lastAction.clear();
};
