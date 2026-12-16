import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const MUSTER_SOLDIERS_BEHIND_FLAG_ENTRY: Omit<ClientChangelogEntry, "createdAt"> = {
  introducedIn: "2026.12.16",
  title: "Mustering troops stay behind the flag",
  why: "On the 3D map, troops gathering at a muster flag were drawn on top of the banner and plinth, even when they stood behind them.",
  changes: [
    "Troops behind a muster flag are now hidden by its banner and plinth"
  ]
};
