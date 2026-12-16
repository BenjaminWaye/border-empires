import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const BUSY_SERVER_ORDERS_ENTRY: ClientChangelogEntry = {
  createdAt: 1797371571265,
  introducedIn: "2026.12.15",
  title: "No more false \"Simulation unavailable\"",
  why: "When the server was busy for a few seconds, an order could show \"Simulation unavailable\" and be rolled back, then carry out anyway a moment later.",
  changes: [
    "Orders like expanding, attacking and building now wait out a busy server instead of failing after 2.5 seconds. You may still see a \"delayed\" notice while they wait.",
    "These orders now report \"Simulation unavailable\" only if the server still hasn't taken them after about 12 seconds."
  ]
};
