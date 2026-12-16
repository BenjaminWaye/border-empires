import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const FLAG_MENU_OPENS_ENTRY: Omit<ClientChangelogEntry, "createdAt"> = {
  introducedIn: "2026.12.09",
  title: "Tapping your flag opens its menu",
  why: "On a frontier flag, Build Relay Beacon took the main button, and Disband Flag was hidden behind Flag ▸.",
  changes: [
    "Tapping your flag opens its menu, with Disband Flag in it.",
    "Flag is the main button on your flag's tile unless an attack is ready; the tile's other main action stays beside it."
  ]
};
