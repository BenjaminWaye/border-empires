import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const SIEGE_RANGE_BY_TIER_ENTRY: ClientChangelogEntry = {
  createdAt: 1797407271740,
  introducedIn: "2026.12.16",
  title: "Higher siege tiers reach further",
  why: "Every siege tier reached the same 5 tiles, so upgrading only raised the attack bonus.",
  changes: [
    "Siege Batteries reach 5 tiles, Siege Towers 6 and Dread Towers 7. The range outline on the map grows to match.",
    "The siege tier picker now shows each tier's range next to its attack bonus.",
    "A siege engine that has gone dormant no longer fires or counts toward your range outline."
  ]
};
