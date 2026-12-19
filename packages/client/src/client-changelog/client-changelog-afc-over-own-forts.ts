import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const AFC_OVER_OWN_FORTS_ENTRY: ClientChangelogEntry = {
  createdAt: 1797670949098,
  introducedIn: "2026.12.19",
  title: "Build AFC over your own Palisades",
  why: "A Palisade or Fort can stand on an AFC, but a tile holding one, or with one next to it, couldn't take a new AFC, so Build AFC simply never showed up there.",
  changes: [
    "Build AFC and replacement AFCs now land on a tile holding your own Palisade or Fort, and next to your own forts. The forts stay where they are.",
    "Another player's fort, and any other building or resource, still blocks the landing spot and the 8 tiles around it."
  ]
};
