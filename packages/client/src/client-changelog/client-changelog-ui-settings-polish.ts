import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const UI_SETTINGS_POLISH_ENTRY: Omit<ClientChangelogEntry, "createdAt"> = {
  introducedIn: "2026.11.28",
  title: "Settings opens clear of the buttons",
  why: "On desktop the top-left buttons covered the Settings title, and on phones the AFC reminder sat over the list.",
  changes: [
    "On desktop, Settings never opens under the top-left buttons, so its title and Close button stay visible",
    "AFC reminders (offline, or a new AFC on its way) hide while Settings is open"
  ]
};
