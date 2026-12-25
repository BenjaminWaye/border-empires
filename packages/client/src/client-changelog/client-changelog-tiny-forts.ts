import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const TINY_FORTS_ENTRY: ClientChangelogEntry = {
  createdAt: 1798032282646,
  introducedIn: "2026.12.23",
  title: "Tiny forts mark garrisoned land",
  why: "You can see where defenders are stationed even on open ground.",
  changes: [
    "Defenders run out of a tiny fort when attacked. On hills they take the highest ground.",
    "The flag flies your House colour and crest. Houses without a crest use gold chevrons.",
    "Building on the tile replaces the marker. It grants no extra defense."
  ]
};
