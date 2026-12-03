import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const AFC_SCREEN_TIDY_ENTRY: Omit<ClientChangelogEntry, "createdAt"> = {
  introducedIn: "2026.12.03",
  title: "One title on the AFC screen",
  why: "The AFC screen showed its name twice and had two close buttons.",
  changes: ["The AFC screen keeps the Campaign Loadout title and closes with Map (or Esc), like the other screens"]
};
