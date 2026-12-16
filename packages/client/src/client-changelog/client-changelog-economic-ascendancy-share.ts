import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const ECONOMIC_ASCENDANCY_SHARE_ENTRY: Omit<ClientChangelogEntry, "createdAt"> = {
  introducedIn: "2026.12.09",
  title: "Economic Ascendancy: own 55% of the world's coin",
  why: "Beating only the runner-up by 33% let a House win while most of the world's economy was in other hands.",
  changes: [
    "Economic Ascendancy now needs 55% of all coin income on the map while out-earning every rival, still with at least 1,000 coin/day, held for 24 hours",
    "The victory card shows your share of world income and the world total",
    "Metropolitan Concession lowers the share its House needs to 45%"
  ]
};
