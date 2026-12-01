import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const INTEGRITY_TAKE_HOLE_ENTRY: Omit<ClientChangelogEntry, "createdAt"> = {
  introducedIn: "2026.12.01",
  title: "Take a hole in one tap",
  why: "When Integrity fell because of a hole in your land, its button only moved the map there, so you had to hunt for the tile's menu.",
  changes: [
    "A hole's button now reads \"Take (x, y)\" and opens that tile's menu, with Expand To ready",
    "Holes listed in the Integrity panel work the same way",
    "Other causes keep \"Show (x, y)\""
  ]
};
