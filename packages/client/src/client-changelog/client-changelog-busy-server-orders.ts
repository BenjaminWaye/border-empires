import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const BUSY_SERVER_ORDERS_ENTRY: ClientChangelogEntry = {
  createdAt: 1797371571265,
  introducedIn: "2026.12.15",
  title: "No more false \"Simulation unavailable\"",
  why: "When the server was busy for a few seconds, an order could show \"Simulation unavailable\" and be rolled back, then carry out anyway a moment later.",
  changes: [
    "Orders sent while the server is busy now wait for it instead of failing after 2.5 seconds.",
    "\"Simulation unavailable\" now shows only if the server hasn't answered after 12 seconds."
  ]
};
