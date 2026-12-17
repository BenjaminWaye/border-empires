import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const TOWN_PLOT_FILL_ENTRY: ClientChangelogEntry = {
  createdAt: 1797544015649,
  introducedIn: "2026.12.17",
  title: "Build many town buildings in fewer taps, without the lag",
  why: "Building ten Manufactories took twenty-odd taps, and every build paused the game while it worked out the town again.",
  changes: [
    "On a phone, Build here keeps the plot picker open with the next open plot framed, so each further building is one tap",
    "Build on all open plots (in the plot picker) and Place on every open plot (on the town screen) queue the building on every open plot in one press",
    "Each build from the town screen does far less work, so it no longer stalls"
  ]
};
