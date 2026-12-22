import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const AWAY_DIPLOMACY_ALERT_ENTRY: ClientChangelogEntry = {
  createdAt: 1797890293142,
  introducedIn: "2026.12.21",
  title: "Truces that lapsed while you were away",
  why: "Truces ended and truce offers ran out overnight, and nothing said so when you came back.",
  changes: [
    "The Chronicle opens with a While you were away list: truces that ended and truce offers that expired",
    "An expired truce offer now has its own Chronicle row, for both Houses",
    "A truce that runs out while you play is marked on the map"
  ]
};
