import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const HOUSE_THREADS_ENTRY: Omit<ClientChangelogEntry, "createdAt"> = {
  introducedIn: "2026.11.29",
  title: "Message other rulers",
  why: "A note on an offer was the only way to talk to another ruler, so diplomats couldn't simply ask or answer.",
  changes: [
    "Each House in Diplomacy has a Messages tab: short messages to that ruler, up to 280 characters",
    "Offers between you show in the same thread, with their notes",
    "A dot on each House shows if its ruler was active today or this week",
    "Diplomacy's badge counts unread messages",
    "Guest Houses can't be messaged until they save their empire"
  ]
};
