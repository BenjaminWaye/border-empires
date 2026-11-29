// The build chapter's "A Manufactory needs a free food slot" step: its title, why and map mark.
// Grain or fish already in hand comes first (garrison it, or Expand To it inside reach). Without any, the
// step marks an open plot in a garrisoned town for a Farm Plot (manpower, no Coin; tutorial-guide-farm-plot.ts)
// instead of sending the scout drone toward fog that may be open sea (first-15 playtest round 2, 2026-11-28).
// Only with no plot to offer does it fall back to the foothold food step's Explore / Relay Beacon asks.

import { foodCopy, foodSlotAction, needsTownForBuild, targetHighlights } from "./tutorial-guide-foothold-copy.js";
import type { GuideInput } from "./tutorial-guide-steps.js";

const PLOT_STEP = {
  plot: { title: "Tap the marked plot by your town, then Build Farm Plot", why: "A Farm Plot adds a food slot. It costs manpower, not coin." },
  plotUnderway: { title: "Your Farm Plot is going up: wait for it to finish", why: "Its food slot frees up when it's built." }
} as const;

const FARM_PLOT_HINT = " No food nearby? Build a Farm Plot by your town with manpower.";

const copyOf = (i: GuideInput): { title: string; why: string } => {
  const action = foodSlotAction(i);
  return action === "plot" || action === "plotUnderway" ? PLOT_STEP[action] : foodCopy(i);
};

export const foodSlotTitle = (i: GuideInput): string => `A Manufactory needs a free food slot. ${copyOf(i).title}`;

export const foodSlotWhy = (i: GuideInput): string => {
  const action = foodSlotAction(i);
  if (action === "plot" || action === "plotUnderway") return `All your food slots are in use. ${copyOf(i).why}`;
  return `All your food slots are in use. ${foodCopy(i).why}${needsTownForBuild(i) ? "" : FARM_PLOT_HINT}`;
};

export const foodSlotHighlights = (i: GuideInput): ReadonlyArray<{ x: number; y: number }> => {
  const action = foodSlotAction(i);
  if (action === "plotUnderway") return [];
  if (action === "plot") {
    const site = i.farmPlot?.().site;
    return site ? [site] : [];
  }
  return targetHighlights("food")(i);
};
