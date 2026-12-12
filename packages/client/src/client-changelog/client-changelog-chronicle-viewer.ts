import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const CHRONICLE_VIEWER_ENTRY: Omit<ClientChangelogEntry, "createdAt"> = {
  introducedIn: "2026.12.12",
  title: "Flip through Chronicle events on the map",
  why: "After Show on a phone, the bar at the bottom could only go back to the list, so it sat over the map until you closed the Chronicle by hand.",
  changes: [
    "‹ › on the bar step to the previous or next place in the list, with a count like \"2 of 7\"",
    "Event rows follow the list's filter, so a House filter steps through that House's events; a drone find steps through every listed drone find; forecasts and survey clues step among themselves",
    "✕ stops looking and closes the Chronicle; List goes back to the list"
  ]
};
