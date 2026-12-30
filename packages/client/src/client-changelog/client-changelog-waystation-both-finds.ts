import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const WAYSTATION_BOTH_FINDS_ENTRY: ClientChangelogEntry = {
  createdAt: 1798584622000,
  introducedIn: "2026.12.29",
  title: "Read both waystation finds",
  why: "Pressing Open on one find closed the card before you could read about the other.",
  changes: [
    "If you leave the card with a find unread, it comes back open on that one.",
    "Open on a commissioned Manifest now shows it. In the browser it only closed the card."
  ]
};
