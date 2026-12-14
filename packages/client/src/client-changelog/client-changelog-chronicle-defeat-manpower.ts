import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const CHRONICLE_DEFEAT_MANPOWER_ENTRY: ClientChangelogEntry = {
  createdAt: 1797233604902,
  introducedIn: "2026.12.14",
  title: "Heaviest Defeat and Manpower Surge tell the real story",
  why: "Heaviest Defeat counted frontier won and lost again within the day, and Manpower Surge said an empire was \"raising an army\" just because it grew.",
  changes: [
    "Heaviest Defeat now goes to the empire whose realm shrank most after ground won back, and says how many lost tiles were garrisoned. It no longer appears for an empire that ended the day bigger",
    "Manpower Surge now goes to the empire whose manpower cap grew fastest relative to its coin income, and no longer claims an army was raised"
  ]
};
