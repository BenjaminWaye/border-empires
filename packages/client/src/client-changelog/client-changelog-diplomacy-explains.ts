import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const DIPLOMACY_EXPLAINS_ENTRY: Omit<ClientChangelogEntry, "createdAt"> = {
  introducedIn: "2026.12.10",
  title: "Diplomacy says why",
  why: "A greyed Extend gave its reason only on hover, a full House's supply limit didn't say when it would free up, and unanswered letters said nothing.",
  changes: [
    "A greyed Extend 12h or 24h says why under the buttons",
    "When a House is at 16/16 supply agreements, the deal says when its next one ends",
    "A thread says \"No reply yet\" once your last letter has waited an hour"
  ]
};
