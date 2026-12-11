import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const SPACE_VIEW_CLUTTER_ENTRY: Omit<ClientChangelogEntry, "createdAt"> = {
  introducedIn: "2026.12.11",
  title: "Space View: clearer cards, and nothing in their way",
  why: "In Space View the Explore button and the home button sat over the Court's letter and the cards, used cards stayed on screen with planets glowing through them, and some cards were hard to read.",
  changes: [
    "The Explore button and scout drone report stay on the season map and come back when you return to it",
    "Once your decree or a system's order is used, its cards hide. Only the time until the next one shows, with a button to the next system that still has an order ready",
    "On phones the home button sits in the top-right corner instead of over the cards and the letter, and the empty strip at the top is gone",
    "Greyed-out cards no longer let the planets show through them",
    "Build time is always the badge in a card's corner. A card that spends nothing says \"No cost\", and a threatened system's Fighter card says when the raid lands",
    "The race bar says what it counts (Domain and your rank), and each system's stability number is labelled",
    "Cards in a hand line up at the same height, Decline is easier to tap, and a row of cards fades at the edge when there are more to swipe. The Court's letter fades at the bottom when there is more to read",
    "Wait times no longer read \"23h 60m\""
  ]
};
