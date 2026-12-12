import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const AI_SIEGE_SPACING_ENTRY: Omit<ClientChangelogEntry, "createdAt"> = {
  introducedIn: "2026.12.12",
  title: "AI stops lining borders with siege batteries",
  why: "Siege batteries' attack bonuses don't stack -- the strongest one in range counts -- but AI empires built them side by side along a border, spending manpower and Umbrite on batteries that added nothing.",
  changes: [
    "AI empires only build a siege battery where it would cover enemy ground none of their own batteries already covers"
  ]
};
