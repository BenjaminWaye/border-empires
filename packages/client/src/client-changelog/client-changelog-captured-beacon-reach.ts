import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const CAPTURED_BEACON_REACH_ENTRY: ClientChangelogEntry = {
  createdAt: 1798232387120,
  introducedIn: "2026.12.25",
  title: "Captured beacons stop showing rival reach",
  why: "Your land could keep a rival's stripes after you took the Relay Beacon behind them, even after a reload.",
  changes: [
    "Rival reach clears as soon as the fight is won.",
    "Reloading or reconnecting no longer brings the old stripes back."
  ]
};
