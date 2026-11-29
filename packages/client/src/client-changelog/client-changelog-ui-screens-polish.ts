import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const UI_SCREENS_POLISH_ENTRY: Omit<ClientChangelogEntry, "createdAt"> = {
  introducedIn: "2026.11.28",
  title: "Chronicle and Ranks tidy-up",
  why: "Chronicle marked a quiet day as a loss, and on phones Ranks crests poked out of their card.",
  changes: [
    "Chronicle's last-24-hours counts show a plain 0 instead of a red −0 lost or a green +0 claimed",
    "On phones, Ranks keeps every House crest inside its card at the start of a track"
  ]
};
