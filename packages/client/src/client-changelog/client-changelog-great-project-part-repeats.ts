import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const GREAT_PROJECT_PART_REPEATS_ENTRY: ClientChangelogEntry = {
  createdAt: 1798239183056,
  introducedIn: "2026.12.25",
  title: "Great Project parts can't be ordered twice",
  why: "The build list offered parts you had already queued, and parts of a Great Project that was already finished.",
  changes: [
    "A queued part is greyed out in every city, with the city it is queued in.",
    "Parts of a finished Great Project are greyed out."
  ]
};
