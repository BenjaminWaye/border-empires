import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const WHILE_AWAY_ENTRY: ClientChangelogEntry = {
  createdAt: 1798561661474,
  introducedIn: "2026.12.29",
  title: "The Chronicle opens with the night's news",
  why: "It counted your own work from the evening before, so a bad night could read as a big gain.",
  changes: [
    "After a night away the summary reads \"While you were away\" and counts only what happened after you left.",
    "It says when the coin that came in now covers the next Manifest.",
    "The guide's \"Tap your manpower gauge\" step is done once you press the round button, whatever it says."
  ]
};
