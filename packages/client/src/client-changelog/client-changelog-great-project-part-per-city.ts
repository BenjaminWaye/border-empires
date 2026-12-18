import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const GREAT_PROJECT_PART_PER_CITY_ENTRY: ClientChangelogEntry = {
  createdAt: 1797544648514,
  introducedIn: "2026.12.17",
  title: "Great Project parts: one per city, and the menu says where each one is",
  why: "Two different Great Project parts could end up in the same city, and every built part read \"Part already built in nearby town\", even when it stood in the city you were looking at.",
  changes: [
    "Each city can hold one Great Project part; a second part in the same city is now refused",
    "A built part now reads \"Already built in this city\" or names the town it stands in",
    "A part blocked only because this city already holds another part now says so, and names that part"
  ]
};
