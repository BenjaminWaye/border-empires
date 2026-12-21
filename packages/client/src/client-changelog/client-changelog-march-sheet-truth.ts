import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const MARCH_SHEET_TRUTH_ENTRY: ClientChangelogEntry = {
  createdAt: 1797880520936,
  introducedIn: "2026.12.21",
  title: "March sheet checks before Go",
  why: "Marches across water showed odds and then stopped with No land route, and Go stayed live past the manpower pool.",
  changes: [
    "Targets across water say No land route (water); Go waits for Send anyway",
    "The march sheet shows what it needs against your pool, and says when it may stop short",
    "Sheets warn when a capture would drop Integrity by 5 points or more",
    "Launch Attack on a single tile has the same effort slider as the march sheet"
  ]
};
