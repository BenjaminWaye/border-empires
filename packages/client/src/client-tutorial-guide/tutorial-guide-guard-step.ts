// "Train a regiment to guard your town" (standing regiments only). Six-player playtest 2026-12-31, pt-grandparent
// followed the guide to its end, choosing to grow in peace, and lost every tile to a House from across the water that
// night: "I did everything the guide asked. Yesterday the game never made me feel that I needed soldiers." Only
// First battle had her train one, so it is now a step on both paths, before Diplomacy.
import { REGIMENT_GARRISON_RADIUS_TILES } from "@border-empires/shared";
import { needsTownForBuild, targetHighlights, townTitle, townWhy } from "./tutorial-guide-foothold-copy.js";
import type { GuideStepDef } from "./tutorial-guide-steps.js";

export const GUIDE_GUARD_STEP: GuideStepDef = {
  id: "build-guard",
  chapter: "build",
  regimentsOnly: true,
  title: (i) => (needsTownForBuild(i) ? townTitle(i) : "Tap your marked town, then Build, Military and Regiment"),
  why: (i) => (needsTownForBuild(i) ? townWhy(i) : `${i.regiments?.protectedFor ? `Your town and AFC can't be taken for ${i.regiments.protectedFor}, the rest of your land can.` : "Rivals attack while you're away."} A regiment defends your land within ${REGIMENT_GARRISON_RADIUS_TILES} tiles.`),
  isDone: (i) => (i.regiments?.owned ?? 0) > 0,
  highlight: (i) => (needsTownForBuild(i) ? targetHighlights("town")(i) : i.buildTargetTiles.slice(0, 1)),
  anchor: "trainRegiment"
};
