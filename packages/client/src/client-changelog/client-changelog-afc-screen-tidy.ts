import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const AFC_SCREEN_TIDY_ENTRY: Omit<ClientChangelogEntry, "createdAt"> = {
  introducedIn: "2026.12.03",
  title: "Tidier AFC and account screens",
  why: "The AFC screen showed its name twice with two close buttons, phone panels had turned navy, and the name editor had a pale box and a Save button below the card.",
  changes: [
    "The AFC screen keeps the Campaign Loadout title and closes with Map (or Esc), like the other screens",
    "On phones, Settings and the AFC screen use the game's brass-and-leather panel again instead of navy",
    "Update your empire: the name field and custom colour match the game's style, and Save fits on screen"
  ]
};
