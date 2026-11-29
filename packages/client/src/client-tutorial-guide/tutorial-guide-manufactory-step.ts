// The build chapter's "build a Manufactory" step: its title, why and map marks. Only towns with an open plot are
// marked (and get the build menu's "★ Recommended", tutorial-guide.ts): a town whose plots are all taken reads
// "No open build plot next to this town" in its Build list. With none, the step marks a plot by the nearest town
// to take first (first-15 playtest round 3, pt-oldphone: stuck on a recommended row that couldn't be built).

import type { GuideInput } from "./tutorial-guide-input-types.js";
import { needsTownForBuild, targetHighlights, townTitle, townWhy } from "./tutorial-guide-foothold-copy.js";

type Point = { x: number; y: number };

/** The marked towns the Manufactory can go on now. */
export const manufactoryTowns = (i: GuideInput): ReadonlyArray<Point> => i.buildPlots?.().towns ?? i.buildTargetTiles;

/** No marked town has an open plot: the step asks for a plot first. */
const plotsFull = (i: GuideInput): boolean => !needsTownForBuild(i) && manufactoryTowns(i).length === 0;

export const buildFirstTitle = (i: GuideInput): string => {
  if (needsTownForBuild(i)) return `A Manufactory needs a town. ${townTitle(i)}`;
  if (plotsFull(i)) {
    const claim = i.buildPlots?.().claim;
    return claim ? `Your town has no open plot: tap the marked land, then ${claim.action}` : "Your town has no open plot: take another town for your Manufactory";
  }
  return i.manufactoryUnlocked
    ? "Tap your marked town and build a Manufactory"
    : "Your Industrial Tooling Module is docking at your AFC: then build a Manufactory on your marked town";
};

export const buildFirstWhy = (i: GuideInput): string => {
  if (needsTownForBuild(i)) return townWhy(i);
  if (plotsFull(i)) return "A Manufactory goes on a garrisoned plot next to a town. Every plot there is in use.";
  return "Build it on your town or right next to it. It earns coin.";
};

export const buildFirstHighlight = (i: GuideInput): ReadonlyArray<Point> => {
  if (needsTownForBuild(i)) return targetHighlights("town")(i);
  if (plotsFull(i)) {
    const claim = i.buildPlots?.().claim;
    return claim ? [{ x: claim.x, y: claim.y }] : [];
  }
  return manufactoryTowns(i);
};
