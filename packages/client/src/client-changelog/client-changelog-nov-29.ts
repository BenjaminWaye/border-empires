import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const NOV_29_CHANGELOG: ClientChangelogEntry[] = [
  {
    introducedIn: "2026.11.29",
    createdAt: 1795978453828,
    title: "No more \"Maybe your empire is in ruins\"",
    why: "Zero coin income popped a guess that your empire might be gone, with a Respawn button that only reloaded the page.",
    changes: [
      "Zero income no longer opens a popup",
      "If your empire falls, \"Your empire fell\" names who took it and shows your new start"
    ]
  }
];
