import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const ORB_EXPLORE_ENTRY: ClientChangelogEntry = {
  createdAt: 1798581045533,
  introducedIn: "2026.12.29",
  title: "Drones left? The button says so",
  why: "The round button could say \"I'm done\" while scout drones were still waiting to be sent.",
  changes: [
    "The round manpower button now offers Explore while you have drones left. Tap it to plan a flight; where to is up to you."
  ]
};
