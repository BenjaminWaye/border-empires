import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const PLOT_REMOVE_ENTRY: Omit<ClientChangelogEntry, "createdAt"> = {
  introducedIn: "2026.12.08",
  title: "Clear a full town plot",
  why: "With a plot selected, the town screen offered only Abandon and Disable, so a town with every plot built could never make room for a new building.",
  changes: [
    "Selecting a built plot in the town screen now offers Remove for what stands on it; removing its building frees the plot"
  ]
};
