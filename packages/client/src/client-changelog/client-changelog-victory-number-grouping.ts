import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const VICTORY_NUMBER_GROUPING_ENTRY: Omit<ClientChangelogEntry, "createdAt"> = {
  introducedIn: "2026.12.03",
  title: "Easier-to-read victory targets",
  why: "Ranks showed long numbers like \"Need 55979 land tiles\" without separators.",
  changes: [
    "Victory paths in Ranks, the contest-end screen and the leaderboard group large numbers (55,979; 1,000 gross coin/day)"
  ]
};
