import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const CHRONICLE_PHONE_LAYOUT_ENTRY: Omit<ClientChangelogEntry, "createdAt"> = {
  introducedIn: "2026.11.28",
  title: "Chronicle reads properly on a phone",
  why: "On a phone, Show opened the tile's sheet on top of the Chronicle sheet so the two stacked into an unreadable pile, and the summary boxes stayed pinned above the list, leaving only a couple of events visible.",
  changes: [
    "Show moves the Chronicle out of the way while the tile's sheet is open; close that sheet and the Chronicle comes back where you left it",
    "The \"Since you last looked\" and \"Last 24 hours\" boxes now scroll with the events, so the list gets the whole sheet"
  ]
};
