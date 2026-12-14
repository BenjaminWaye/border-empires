import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const QUEUED_EXPANSION_POPUP_REMOVED_ENTRY: ClientChangelogEntry = {
  createdAt: 1797195831393,
  introducedIn: "2026.12.13",
  title: "Queued expansions show on the map",
  why: "Expanding to a tile behind earlier expansions opened a warning popup that read like an error.",
  changes: [
    "Expanding behind earlier expansions no longer opens a warning popup. The tile shows a short Queued #2 marker instead, and the tracker still lists your queue."
  ]
};
