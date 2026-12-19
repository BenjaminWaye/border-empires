import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const WORLDBREAKER_BROADCAST_FIX_ENTRY: ClientChangelogEntry = {
  createdAt: 1797707053222,
  introducedIn: "2026.12.19",
  title: "See every Worldbreaker Shot land",
  why: "A Worldbreaker Shot destroyed buildings but nothing else happened: no charge, no shell, no shake, no crater and no news of the strike.",
  changes: [
    "Every player now sees the engine charge and fire, the shell fall and the ground shake, followed by the strike report",
    "The crater and burnt ground a shot leaves now appear on the map, as do the burn marks from Sky Dock bombardments"
  ]
};
