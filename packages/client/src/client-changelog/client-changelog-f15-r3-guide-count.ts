import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const F15_R3_GUIDE_COUNT_ENTRY: Omit<ClientChangelogEntry, "createdAt"> = {
  introducedIn: "2026.11.28",
  title: "Guide count and town numbers agree",
  why: "Trying the other guide path undid Guide complete, the town card left out AFC upgrades, and a town read Unfed while its garrison was on the way.",
  changes: [
    "Guide complete stays complete: the other path is its own short run with its own count",
    "Path buttons show how many steps they add",
    "The town card and Town Focus preview include AFC upgrades like Founding Concession",
    "A town reads Garrisoning… until its garrison lands, not Unfed"
  ]
};
