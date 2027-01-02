// The choice card and the "Grow your town" path (owner decision 2026-11-28):
// a calm ending that teaches spending manpower on the player's own town, with
// fighting optional (tutorial-guide-paths.ts). Existing mechanics only:
//
// 1. Expand To a tile a few out: one order claims every tile on the way.
// 2. Garrison the plots around the town: garrisoned plots feed it.
// 3. Build a Farm Plot on one: manpower only, no Coin, adds a food slot.
// 4. Tap the town to see its growth toward City.
// 5. Finish.
//
// Every step's target is ringed through the guide's map highlights, which both
// renderers draw, so "Show me" works in 2D and true-3D alike.

import type { GuideInput, GuideStepDef } from "./tutorial-guide-steps.js";
import type { GuideIslandDock, GuideIslandDockAction } from "./tutorial-guide-island-dock.js";
import { GUIDE_CHOICE_STEP_ID, GUIDE_PATH_FINISH, guideBattleReady, guideCampReachable } from "./tutorial-guide-paths.js";
import { needsTownForBuild, targetHighlights, townTitle, townWhy } from "./tutorial-guide-foothold-copy.js";
import { farmPlotWhy } from "./tutorial-guide-farm-plot.js";
import { turnFinishTitle, turnFinishWhy } from "./tutorial-guide-turn-finish.js";

/** One card, two buttons: the card renders "First battle" and "Grow your town" (tutorial-guide-card.ts). */
export const GUIDE_CHOICE_STEP: GuideStepDef = {
  id: GUIDE_CHOICE_STEP_ID,
  chapter: "choice",
  title: (i) => (guideBattleReady(i) ? (i.regiments?.waiting || i.regiments?.onFlags ? "Your regiment is ready: pick what's next" : "Your regiment is on its way: pick what's next") : "Pick how to finish the guide"),
  why: (i) => (guideCampReachable(i) ? "Fight Insurgents, or grow in peace. Try the other later." : "No Insurgent camp in reach. Grow your town."),
  isDone: () => false,
  acknowledge: true,
  choice: true
};

const garrisonTitle = (i: GuideInput): string => {
  if (needsTownForBuild(i)) return townTitle(i);
  const grow = i.grow();
  if (grow.garrisonTargets.length > 0) return "Tap the marked land by your town, then Garrison";
  if (grow.claimTargets.length > 0) return "Tap the marked land by your town, then Expand To";
  return "Garrison the land around your town";
};

const garrisonHighlight = (i: GuideInput): ReadonlyArray<{ x: number; y: number }> => {
  if (needsTownForBuild(i)) return targetHighlights("town")(i);
  const grow = i.grow();
  return grow.garrisonTargets.length > 0 ? grow.garrisonTargets : grow.claimTargets;
};

const farmTitle = (i: GuideInput): string => {
  if (needsTownForBuild(i)) return townTitle(i);
  const plot = i.farmPlot?.();
  if (plot?.underway) return "Your Farm Plot is going up";
  return plot?.site ? "Tap the marked plot, then build a Farm Plot" : "Garrison land by your town for a Farm Plot";
};

const farmHighlight = (i: GuideInput): ReadonlyArray<{ x: number; y: number }> => {
  if (needsTownForBuild(i)) return targetHighlights("town")(i);
  const site = i.farmPlot?.().site;
  return site ? [site] : garrisonHighlight(i);
};

// Six-player playtest 2026-12-31 (pt-grandparent): every tile of the island was already hers, so this step had nothing to
// mark and could not be done; the dock, the only way on, was never mentioned.
const WHOLE_ISLAND_DOCK: Record<GuideIslandDockAction, string> = {
  expand: "This land is all yours: tap the marked dock, then Expand To",
  garrison: "This land is all yours: tap the marked dock, then Garrison",
  cross: "This land is all yours: tap the marked dock, then Cross the sea"
};

/** The dock to leave by, once no free land touches the player's own. */
const wayOffLand = (i: GuideInput): GuideIslandDock | undefined => (i.grow().noLandLeft ? i.landDock?.() : undefined);

const expandTitle = (i: GuideInput): string => {
  if (i.grow().expandTargets.length > 0) return "Tap the marked tile, then Expand To";
  const dock = wayOffLand(i);
  return dock ? WHOLE_ISLAND_DOCK[dock.action] : "Tap land inside your reach, then Expand To";
};

const expandHighlight = (i: GuideInput): ReadonlyArray<{ x: number; y: number }> => {
  const dock = wayOffLand(i);
  return dock ? [{ x: dock.x, y: dock.y }] : i.grow().expandTargets;
};

export const GROW_EXPAND_STEP_ID = "grow-expand";

export const GUIDE_GROW_STEPS: readonly GuideStepDef[] = [
  {
    id: GROW_EXPAND_STEP_ID,
    chapter: "grow",
    title: expandTitle,
    why: (i) => (wayOffLand(i) ? "A garrisoned dock lets your troops cross to new land." : "Expand To claims every tile on the way. Take 2 tiles or more."),
    // One route of 2+ tiles, or land grown by 2+ tiles while the step is up (GuideGrow.landGained), or nothing left to
    // claim inside reach: pointing past it opened "Can't garrison it" on the player (fast playtest run 8, pt-grandparent).
    isDone: (i) => i.grow().expandQueued || i.grow().landGained >= 2 || i.grow().reachClaimed,
    highlight: expandHighlight,
    path: "grow"
  },
  {
    id: "grow-garrison",
    chapter: "grow",
    title: garrisonTitle,
    why: (i) => (needsTownForBuild(i) ? townWhy(i) : "Garrisoned land around a town feeds it. Fed towns grow."),
    isDone: (i) => !needsTownForBuild(i) && i.grow().ringGarrisoned && i.grow().garrisonTargets.length === 0,
    highlight: garrisonHighlight,
    path: "grow"
  },
  {
    id: "grow-farm",
    chapter: "grow",
    title: farmTitle,
    why: (i) => (needsTownForBuild(i) ? townWhy(i) : farmPlotWhy(i, "A Farm Plot adds food. It costs manpower, no coin.")),
    isDone: (i) => !needsTownForBuild(i) && (i.grow().farmPlotOwned || Boolean(i.farmPlot?.().underway)),
    highlight: farmHighlight,
    path: "grow"
  },
  {
    id: "grow-watch",
    chapter: "grow",
    title: (i) => (needsTownForBuild(i) ? townTitle(i) : "Tap your town to see it grow toward City"),
    why: (i) => (needsTownForBuild(i) ? townWhy(i) : "Fed towns grow while you're away. Cities earn more."),
    isDone: (i) => !needsTownForBuild(i) && i.grow().townViewed,
    highlight: (i) => {
      if (needsTownForBuild(i)) return targetHighlights("town")(i);
      const town = i.grow().town;
      return town ? [town] : [];
    },
    path: "grow"
  },
  {
    id: GUIDE_PATH_FINISH.grow,
    chapter: "turn",
    title: () => turnFinishTitle(),
    why: (i) => turnFinishWhy(i.manpower),
    isDone: () => false,
    acknowledge: true,
    path: "grow"
  }
];
