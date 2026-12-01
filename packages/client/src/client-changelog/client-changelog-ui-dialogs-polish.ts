import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const UI_DIALOGS_POLISH_ENTRY: Omit<ClientChangelogEntry, "createdAt"> = {
  introducedIn: "2026.11.28",
  title: "Matching prompts",
  why: "Two prompts still wore older styles that didn't match the rest of the game.",
  changes: [
    "The \"3D is running slow\" prompt is a compact card in the game's ink and brass, with no empty picture panel on desktop",
    "The analytics question at the bottom of the screen uses the game's colours and type"
  ]
};
