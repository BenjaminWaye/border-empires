import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const SIEGE_RANGE_OUTLINE_ENTRY: ClientChangelogEntry = {
  createdAt: 1797371608745,
  introducedIn: "2026.12.15",
  title: "Your siege range is always marked on the map",
  why: "You couldn't see how far your siege engines reach without selecting one, and on a phone the menus cover the map when you do.",
  changes: [
    "A faint dashed ember line now marks the edge of the area your active Siege Batteries, Siege Towers and Dread Towers cover. Small arrowheads point outward, toward what they can hit.",
    "Attacks on tiles inside the line get your siege bonus. If a target is outside it, you need another engine closer."
  ]
};
