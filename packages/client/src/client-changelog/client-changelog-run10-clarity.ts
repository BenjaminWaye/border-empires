import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const RUN10_CLARITY_ENTRY: ClientChangelogEntry = {
  createdAt: 1798583794974,
  introducedIn: "2026.12.29",
  title: "Rank changes, oaths and flag orders spelled out",
  why: "Players missed that they had dropped in rank overnight, and that the House leading the race was sworn to them.",
  changes: [
    "The Chronicle shows how your rank changed since your last visit.",
    "Ranks marks a leader who is sworn to you, or who is your liege.",
    "The attack screen says what the order you pick for a new flag does.",
    "The Manifest says what each ability does, and Siphon says what it takes and how far it reaches."
  ]
};
