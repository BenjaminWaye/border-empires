import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const STALE_TRUCE_OFFERS_ENTRY: ClientChangelogEntry = {
  createdAt: 1797890065668,
  introducedIn: "2026.12.21",
  title: "Stale truce offers clear",
  why: "Old truce offers could outlive their truce and block a fresh offer with \"offer already pending\".",
  changes: [
    "An unanswered extension is withdrawn when its truce ends, and the sender is told",
    "An offer whose payment is being returned no longer blocks a new truce offer",
    "If an AI agrees to a truce but it can't be completed, the sender is told why"
  ]
};
