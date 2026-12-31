import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const FIRST_CONTACT_ENTRY: ClientChangelogEntry = {
  createdAt: 1798652573779,
  introducedIn: "2026.12.30",
  title: "Neighbours call when you land",
  why: "New players could send out every drone and still not know who their nearest neighbour was.",
  changes: [
    "When your base comes down, the Houses nearest to it see it and get in touch, even if your drones never find them.",
    "A House that saw you first says roughly where it lies, such as \"Somewhere to the northeast\". Its profile says so too until you find its land.",
    "A Manifest from a Waystation no longer raises the price of your next one.",
    "The round button keeps its suggestion until you have done it, and a camp or town you take out of view still says so.",
    "Planning a drone flight shows how fast drones come back, and after your first build the button says \"Build another\"."
  ]
};
