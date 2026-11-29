import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const UI_AUTH_POLISH_ENTRY: Omit<ClientChangelogEntry, "createdAt"> = {
  introducedIn: "2026.11.28",
  title: "Easier-to-read sign-in",
  why: "The sign-in buttons had tiny 12px labels, and on phones the card's header sat on its inner frame.",
  changes: [
    "Play now, Continue with Google, Twitch, Discord, Email and Enter the map use larger, readable labels",
    "On phones the sign-in card has more room at its sides, so the header clears the frame"
  ]
};
