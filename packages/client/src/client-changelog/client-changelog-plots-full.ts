import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const PLOTS_FULL_ENTRY: ClientChangelogEntry = {
  createdAt: 1798620030274,
  introducedIn: "2026.12.30",
  title: "A full town says how to make room",
  why: "Build buttons said there was no open plot, but not that you can remove a building to free one.",
  changes: [
    "When every plot is built on, build buttons read \"Plots full. Remove a building first\"."
  ]
};
