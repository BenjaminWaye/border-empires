import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const AFC_CAPTURES_FORTS_ENTRY: ClientChangelogEntry = {
  createdAt: 1797699004144,
  introducedIn: "2026.12.19",
  title: "AFC landings capture forts",
  why: "An AFC landing blew up every fort in its 3×3 landing zone, so a cheap landing could wipe out a rival's Thunder Bastion without a fight.",
  changes: [
    "A landing never destroys a fort. Your own Palisades and Forts anywhere in the landing zone stay.",
    "A hostile House's fort in the landing zone is captured with its tile, as if you had won it in an attack.",
    "The Build AFC warning lists the forts you'll capture."
  ]
};
