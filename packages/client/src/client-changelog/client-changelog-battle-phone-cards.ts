import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const BATTLE_PHONE_CARDS_ENTRY: Omit<ClientChangelogEntry, "createdAt"> = {
  introducedIn: "2026.12.04",
  title: "Battle screen fits phones",
  why: "On phones the battle screen cut House names short, wrapped the defender's role line so the two cards no longer lined up, and split Cancel attack over two lines.",
  changes: [
    "House names use the card's full width on phones",
    "The defender card says Defending instead of repeating the House name above it",
    "Battle buttons stay on one line"
  ]
};
