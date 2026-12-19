import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const WORLDBREAKER_BROADCAST_FIX_ENTRY: ClientChangelogEntry = {
  createdAt: 1797707053222,
  introducedIn: "2026.12.19",
  title: "Worldbreaker Shot plays again",
  why: "A Worldbreaker Shot destroyed buildings but nothing else happened: no charge, no shell, no shake, no crater and no news of the strike.",
  changes: [
    "Every player again sees the engine charge and fire, the shell fall and the ground shake, followed by the strike report",
    "The crater and burnt ground a shot leaves are shown again, as are the burn marks from bombardments"
  ]
};
