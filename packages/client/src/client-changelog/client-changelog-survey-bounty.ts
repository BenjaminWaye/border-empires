import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const SURVEY_BOUNTY_ENTRY: ClientChangelogEntry = {
  introducedIn: "2026.12.27",
  title: "The Court pays for what your drones chart",
  why: "Exploring showed you the world but brought nothing closer, while the next Manifest could be days away.",
  changes: [
    "When a scout drone lands, the Court pays 2 coin for each town it charted on unexplored ground.",
    "Each rival House your drones chart for the first time pays 10 coin, once per Sector Contest.",
    "The landing report shows what you were paid."
  ],
  createdAt: 1798380257407
};
