import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const MINIMAP_RELIC_PRESS_ENTRY: Omit<ClientChangelogEntry, "createdAt"> = {
  introducedIn: "2026.12.09",
  title: "Minimap clicks go where you click",
  why: "Clicking your own land near the minimap's edge could jump to a distant relic whose arrow was pinned there.",
  changes: [
    "No more relic arrows on the minimap's edge; the main map still points to relics off screen",
    "A click on the minimap always moves the view to where you clicked"
  ]
};
