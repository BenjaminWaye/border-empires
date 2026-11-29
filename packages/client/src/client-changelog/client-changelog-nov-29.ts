import type { ClientChangelogEntry } from "./client-changelog-data.js";
import { FEALTY_ONLY_ENTRY } from "./client-changelog-fealty-only.js";

export const NOV_29_CHANGELOG: ClientChangelogEntry[] = [
  {
    introducedIn: "2026.11.29",
    createdAt: 1795978453828,
    title: "No more \"Maybe your empire is in ruins\"",
    why: "Losing your last AFC drops income to zero, and a guess-popup with a Respawn button that only reloaded the page covered the real screen.",
    changes: [
      "Zero income no longer opens a popup",
      "Losing your last AFC shows only \"Your last AFC has been lost\", with its landing, fight-on and withdraw choices"
    ]
  },
  FEALTY_ONLY_ENTRY
];
