import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const SPACE_VIEW_CLUTTER_ENTRY: Omit<ClientChangelogEntry, "createdAt"> = {
  introducedIn: "2026.12.11",
  title: "Space View: no Explore button, and spent cards step aside",
  why: "The Explore button followed you into Space View and sat over the Court's letter and the decree cards, and once you had used your decree or order the greyed-out cards stayed on screen.",
  changes: [
    "The Explore button and scout drone report stay on the season map and come back when you return to it",
    "Once your decree or a system's order is used, its cards hide and only the time until the next one shows",
    "Wait times no longer read \"23h 60m\""
  ]
};
