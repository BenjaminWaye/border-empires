import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const F15_FED_REFRESH_ENTRY: Omit<ClientChangelogEntry, "createdAt"> = {
  introducedIn: "2026.11.28",
  title: "Towns fed as soon as food lands",
  why: "After garrisoning a food tile, the top bar showed free FOOD while the town still read Unfed and 0 coin for up to a minute.",
  changes: [
    "Garrisoning a food tile updates the towns it feeds at once, with their coin"
  ]
};
