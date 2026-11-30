import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const EXPLAIN_FIRST_SIGHT_ENTRY: ClientChangelogEntry = {
  introducedIn: "2026.11.29",
  createdAt: 1795986125050,
  title: "New words explain themselves",
  why: "New players never tapped HUD words to learn them, so jargon lost them for four playtest rounds.",
  changes: [
    "In your first sessions, each HUD word shows its one-line meaning the first time you see it",
    "Garrison, Expand To, manpower, reach and Domain do the same on tile menus, prompts and cards",
    "One at a time, never over an open sheet or the guide; tap anywhere to close"
  ]
};
