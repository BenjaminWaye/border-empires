import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const SCOUT_NEW_FINDS_ENTRY: ClientChangelogEntry = {
  createdAt: 1798049188829,
  introducedIn: "2026.12.23",
  title: "Scout reports show only new finds",
  why: "A drone counted the same neighbour, towns and sites again on every flight.",
  changes: ["A scout report counts only what stands on ground you hadn't explored before the flight"]
};
