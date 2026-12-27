import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const SURVEY_BOUNTY_ENTRY: ClientChangelogEntry = {
  introducedIn: "2026.12.27",
  title: "The Court pays for what your drones chart",
  why: "Exploring showed you the world but brought nothing closer, while the next Manifest could be days away.",
  changes: [
    "When a scout drone lands, the Court pays 2 coin for each town it charted on unexplored ground.",
    "The first 10 rival Houses your drones chart on unexplored ground pay 10 coin each, later ones 2, once per Sector Contest.",
    "The landing report shows what you were paid."
  ],
  createdAt: 1798380257407
};
