import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const POPUP_TAPS_ENTRY: ClientChangelogEntry = {
  createdAt: 1798661488000,
  introducedIn: "2026.12.30",
  title: "Popups no longer take your taps",
  why: "Cards could land right where you were about to tap, and opened instead of what you aimed at.",
  changes: [
    "Your House's sealed charges, the drone report, the guide and the Integrity warning wait until you stop tapping, and let taps through for their first moment.",
    "House introductions also wait while you read a tile or place a building.",
    "The sealed charges step aside while you fight or pick a tile on the map.",
    "The guide and the drone report make room for a question such as \"Ends outside your reach\"."
  ]
};
