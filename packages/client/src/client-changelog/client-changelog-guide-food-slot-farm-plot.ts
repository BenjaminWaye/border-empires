import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const GUIDE_FOOD_SLOT_FARM_PLOT_ENTRY: Omit<ClientChangelogEntry, "createdAt"> = {
  introducedIn: "2026.11.28",
  title: "The guide's food step no longer sends drones to sea",
  why: "With no grain or fish in reach, the \"free food slot\" step sent the scout drone over open sea, again and again, and never moved on.",
  changes: [
    "With no grain or fish to garrison, the step marks a free plot by your town for a Farm Plot: manpower, no coin",
    "While that Farm Plot is going up, the step waits for it instead of asking for more",
    "Explore marks now point at unseen ground next to land you've seen, not out past the coast",
    "The drone's timer no longer sits on the Relay Beacon placement bar",
    "A drone report that lands while a tile sheet is open shows at the top of the map, not over the sheet's buttons"
  ]
};
