import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const UI_HUD_POLISH_ENTRY: Omit<ClientChangelogEntry, "createdAt"> = {
  introducedIn: "2026.11.28",
  title: "Tidier map HUD",
  why: "A few HUD pieces overlapped each other or ran off their frame.",
  changes: [
    "The manpower orb shortens a large reserve (+2.6k reserve) so it stays inside the orb on phones",
    "On wide desktop screens, action results on the map appear below the top-left buttons instead of under them",
    "The AFC offline reminder hides while a town or other full screen is open",
    "The 2D map notice uses the game's colours"
  ]
};
