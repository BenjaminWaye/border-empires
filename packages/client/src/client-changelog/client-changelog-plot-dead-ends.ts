import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const PLOT_DEAD_ENDS_ENTRY: ClientChangelogEntry = {
  createdAt: 1797715463563,
  introducedIn: "2026.12.19",
  title: "Town plot buttons no longer lead nowhere",
  why: "Build buttons stayed live and then failed with \"No open build plot\", Build N offered more than your FOOD could feed, and \"development slots idle\" pointed at nothing to do.",
  changes: [
    "A town's plot buildings, Vivarium and Ancillary Depot included, are greyed out with the reason when no open plot can take them",
    "A plot building is also greyed out, on the town and on the plot, when a queued build holds the last free FOOD or other slot",
    "Build N on town plots stops at what your free FOOD and other slots cover after queued builds, and says so",
    "Build here on a phone checks the building again (coin, tech, limits and slots) before building",
    "The idle development slots hint only shows when there is a plot to build on or garrison, and takes you there",
    "Farm Plots and Hydrogarden Plots are listed under In this town, with their FOOD and any still building"
  ]
};
