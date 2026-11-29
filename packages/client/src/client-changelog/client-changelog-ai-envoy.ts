import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const AI_ENVOY_ENTRY: Omit<ClientChangelogEntry, "createdAt"> = {
  introducedIn: "2026.11.29",
  title: "A card for every House you meet",
  why: "A playtester met a rival House in his first 15 minutes but never saw it act: First Contact fired, and the neighbour stayed out of sight.",
  changes: [
    "The first time you see another House's land, its card arrives: its crest, name and title",
    "Some Houses send an envoy with a demand for fealty, an offer of truce or an offer of trade, at their real price",
    "Answer on the card: the deal, Refuse, or Decide later and deal in Diplomacy. Refusing a demand angers that House",
    "Other Houses' cards offer Write to them, which opens your messages with that House",
    "You get a short look at that House's border where you met it, with Show on map",
    "One card per House per Sector Contest, and none for Houses you had already met"
  ]
};
