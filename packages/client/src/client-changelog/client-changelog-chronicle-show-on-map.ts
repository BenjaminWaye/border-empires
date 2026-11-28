import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const CHRONICLE_SHOW_ON_MAP_ENTRY: Omit<ClientChangelogEntry, "createdAt"> = {
  introducedIn: "2026.11.28",
  title: "Chronicle's Show shows where it happened",
  why: "Show opened the tile's list of orders instead of the event, and on a tile you couldn't see yet it did nothing at all.",
  changes: [
    "Show centres the map on the place and rings it",
    "On a phone the Chronicle steps aside for a bar naming the event; tap \"◂ Chronicle\" (or Esc) to go back where you were",
    "Tap the ringed tile if you want its orders"
  ]
};
