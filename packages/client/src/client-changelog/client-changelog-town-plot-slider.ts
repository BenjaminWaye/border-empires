import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const TOWN_PLOT_SLIDER_ENTRY: ClientChangelogEntry = {
  createdAt: 1797582812125,
  introducedIn: "2026.12.18",
  title: "Choose how many to build with a slider",
  why: "Filling every open plot at once was all or nothing, and it didn't show what the lot would cost before you pressed it.",
  changes: [
    "When picking plots for Manufactories, Depots or Weapons Factories, a slider sets how many to build: the further you pull it, the more plots are framed on the map, starting from the one you chose",
    "The bar shows the total manpower (and coin, if any) for that many, and Build N builds them all",
    "On desktop, Place several… on the town screen opens the same plot selection"
  ]
};
