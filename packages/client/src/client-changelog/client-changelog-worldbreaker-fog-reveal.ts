import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const WORLDBREAKER_FOG_REVEAL_ENTRY: ClientChangelogEntry = {
  createdAt: 1797627037039,
  introducedIn: "2026.12.18",
  title: "Aim the Worldbreaker Shot into fog and watch it land",
  why: "Only enemy land you could see right now was a valid target, and you never saw what the shot actually did to land you couldn't see.",
  changes: [
    "The Worldbreaker Shot can now target enemy land hidden in fog, as long as you have explored it. Unexplored land still can't be targeted",
    "Firing gives you a live look at the area around the target, so you see the shell land and the crater it leaves. The look lasts 5 minutes after impact"
  ]
};
