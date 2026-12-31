import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const SLOW_FLAG_ENTRY: ClientChangelogEntry = {
  createdAt: 1798570904874,
  introducedIn: "2026.12.29",
  title: "Orders wait, and say why",
  why: "When the server was busy, an attack could be cancelled just before its new flag went up. A march whose price jumped didn't say what had changed.",
  changes: [
    "An attack that raises a new flag now waits up to 30 seconds for it, not 5. If your flags are full it says so at once.",
    "When the way to an expansion gets dearer, the message names what changed: sea or a mountain on the way, land another House holds, or land you lost."
  ]
};
