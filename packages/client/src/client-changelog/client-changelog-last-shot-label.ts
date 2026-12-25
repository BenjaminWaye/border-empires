import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const LAST_SHOT_LABEL_ENTRY: ClientChangelogEntry = {
  createdAt: 1798239071225,
  introducedIn: "2026.12.25",
  title: "No more last shot label on the map",
  why: "The warning sat over your Aether Tower for hours, covered the map and could not be dismissed.",
  changes: [
    "Towers down to their last shot no longer carry a label on the map.",
    "Tap the tower and open Details to see its shots left and the hijack warning."
  ]
};
