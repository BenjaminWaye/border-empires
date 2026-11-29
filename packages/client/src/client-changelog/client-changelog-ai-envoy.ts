import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const AI_ENVOY_ENTRY: Omit<ClientChangelogEntry, "createdAt"> = {
  introducedIn: "2026.11.29",
  title: "Rival Houses send an envoy when you meet",
  why: "A playtester met a rival House in his first 15 minutes but never saw it act: First Contact fired, and the neighbour stayed out of sight.",
  changes: [
    "The first time you see a rival House's land, its head sends an envoy: a demand for fealty, an offer of truce or an offer of trade, by its temperament",
    "Answer on the card: the deal at the House's real price, Refuse, or Decide later and deal in Diplomacy",
    "You get a short look at that House's border where you met it, with Show on map",
    "Each House sends one envoy per Sector Contest"
  ]
};
