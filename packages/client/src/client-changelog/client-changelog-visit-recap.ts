import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const VISIT_RECAP_ENTRY: ClientChangelogEntry = {
  createdAt: 1798584878025,
  introducedIn: "2026.12.29",
  title: "I'm done now ends on a full-screen recap",
  why: "The end of a visit was a small card, and it told you to come back in 14 hours when the next manpower batch was due in under three.",
  changes: [
    "\"I'm done\" fills the screen with what you did this visit: tiles, towns, fights and buildings.",
    "It says when your next manpower batch lands. The Chronicle's Ahead tab does too.",
    "Close the game from there with Close tab or Close app, or tap Keep playing."
  ]
};
