import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const UI_SETTINGS_POLISH_ENTRY: Omit<ClientChangelogEntry, "createdAt"> = {
  introducedIn: "2026.11.28",
  title: "Settings opens clear of the buttons",
  why: "On desktop the top-left buttons covered the Settings title, and on phones the AFC reminder sat over the list.",
  changes: [
    "On desktop, Settings opens below the top-left buttons, so its title and Close button are always visible",
    "The AFC offline reminder hides while Settings is open"
  ]
};
