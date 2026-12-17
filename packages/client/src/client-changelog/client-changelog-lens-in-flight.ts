import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const LENS_IN_FLIGHT_ENTRY: ClientChangelogEntry = {
  createdAt: 1797368898502,
  introducedIn: "2026.12.15",
  title: "Map lens button stays up while the scout drone flies",
  why: "On a phone, the scout drone's flight timer took the map lens button's corner, hiding the button for the whole flight.",
  changes: [
    "Phone: the flight timer now sits beside the map lens button, so you can still switch map views while the drone is out."
  ]
};
