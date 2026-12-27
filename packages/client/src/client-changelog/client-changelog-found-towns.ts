import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const FOUND_TOWNS_ENTRY: ClientChangelogEntry = {
  createdAt: 1798392691287,
  introducedIn: "2026.12.27",
  title: "Ahead remembers the towns you found",
  why: "A town your scouts found was easy to lose track of once it went back under fog.",
  changes: [
    "The Chronicle's Ahead tab lists unclaimed towns you have found, nearest your land first. Show centres the map on one.",
    "A town out of sight is marked \"last seen unclaimed\": someone may have taken it since.",
    "Towns you haven't found are never hinted at."
  ]
};
