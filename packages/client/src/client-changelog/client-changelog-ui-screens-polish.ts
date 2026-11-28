import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const UI_SCREENS_POLISH_ENTRY: Omit<ClientChangelogEntry, "createdAt"> = {
  introducedIn: "2026.11.28",
  title: "Cleaner screens on phones",
  why: "Some full screens let the map show through, and Chronicle marked a quiet day as a loss.",
  changes: [
    "Chronicle's last-24-hours counts show a plain 0 instead of a red −0 lost or a green +0 claimed",
    "On phones, Towns, Diplomacy and Ranks darken the whole map behind them, even when the list is short",
    "On phones, Ranks keeps every House crest inside its card at the start of a track"
  ]
};
