import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const WAYSTATION_BOTH_FINDS_ENTRY: ClientChangelogEntry = {
  createdAt: 1798641020000,
  introducedIn: "2026.12.29",
  title: "Read both waystation finds",
  why: "Pressing Open on one find closed the card before you could read about the other.",
  changes: [
    "If Open or Go there takes you away with a find unread, the card comes back open on that one.",
    "Open on a commissioned Manifest now shows it. In the browser it only closed the card."
  ]
};
