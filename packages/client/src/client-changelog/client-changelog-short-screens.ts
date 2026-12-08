import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const SHORT_SCREENS_ENTRY: Omit<ClientChangelogEntry, "createdAt"> = {
  introducedIn: "2026.12.08",
  title: "Manifest fits a short screen",
  why: "On a short phone screen or in landscape, the Manifest list was a blank strip and the selected item's card was too small to reach Commission.",
  changes: [
    "On short screens the Manifest list keeps a usable height, and the page scrolls down to the selected item's card and Commission",
    "Other menu screens scroll the same way instead of cutting off what doesn't fit"
  ]
};
