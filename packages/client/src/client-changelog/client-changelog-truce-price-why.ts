import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const TRUCE_PRICE_WHY_ENTRY: Omit<ClientChangelogEntry, "createdAt"> = {
  introducedIn: "2026.12.11",
  title: "Truce prices say why",
  why: "An AI's truce price rose from 115 to 170 coin with no reason given, so it read as no way to peace.",
  changes: [
    "When you can't meet an AI's truce price, the deal lists what makes it up: the base, tiles you took and repeat truces"
  ]
};
