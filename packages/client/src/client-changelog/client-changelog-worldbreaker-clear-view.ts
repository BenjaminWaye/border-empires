import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const WORLDBREAKER_CLEAR_VIEW_ENTRY: ClientChangelogEntry = {
  createdAt: 1798214396374,
  introducedIn: "2026.12.25",
  title: "Watch your Worldbreaker Shot land",
  why: "Two popups opened over the shot you had just fired, one of them naming you by a string of random letters, and the crater was a pale smear under the territory colour.",
  changes: [
    "The player who fires no longer gets a popup: nothing covers the blast. Everyone else gets one report instead of two",
    "The report names the House that fired, never its internal ID",
    "On the 3D map, the crater and burnt ground now show on top of the territory colour, dark and clear",
    "The crater is redrawn as a real hole: broken walls, a deep pit and a crust of cooling lava, instead of a flat ring with a few glowing lines. On the 3D map you look down into it",
    "Trees caught in the crater are gone, on both the 2D and 3D maps"
  ]
};
