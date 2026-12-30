import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const RUN13_MESSAGES_ENTRY: ClientChangelogEntry = {
  createdAt: 1798637648000,
  introducedIn: "2026.12.30",
  title: "Messages that match what happens",
  why: "A few cards and alerts said something else than what the game then did.",
  changes: [
    "Queuing two builds at once no longer says \"Construction failed\" while both go up.",
    "The Town Captured card counts the FOOD slots Founding Concession saves on your first three towns.",
    "Scarcity Consignment's current delivery follows the deposits you garrison.",
    "A lost attack stays marked on the map as long as a win, and the \"I'm done\" summary counts attacks beaten back.",
    "A Manifest that reveals a resource says when there are no signs of it near your land.",
    "Standings lists every House, not only the top ten and your neighbours."
  ]
};
