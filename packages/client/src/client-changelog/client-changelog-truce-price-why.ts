import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const TRUCE_PRICE_WHY_ENTRY: Omit<ClientChangelogEntry, "createdAt"> = {
  introducedIn: "2026.12.11",
  title: "Truce prices say why",
  why: "An AI's truce price rose from 115 to 170 coin with no reason given, so it read as no way to peace.",
  changes: [
    "When an AI would refuse your truce terms, the deal lists what its price is made of: the base, tiles you took and earlier truces"
  ]
};
