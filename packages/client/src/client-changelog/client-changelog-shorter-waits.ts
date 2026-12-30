import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const SHORTER_WAITS_ENTRY: ClientChangelogEntry = {
  createdAt: 1798584684612,
  introducedIn: "2026.12.29",
  title: "Half the wait for drones and beacons",
  why: "You can finish your turn and leave without waiting on them.",
  changes: [
    "Scout drones fly twice as fast.",
    "Relay Beacons build in 30 seconds instead of a minute. Your first five are still instant."
  ]
};
