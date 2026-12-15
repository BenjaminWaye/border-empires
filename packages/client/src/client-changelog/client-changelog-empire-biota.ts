import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const EMPIRE_BIOTA_ENTRY: ClientChangelogEntry = {
  createdAt: 1797370513851,
  introducedIn: "2026.12.15",
  title: "See how much sedative biota you have",
  why: "Biota was only shown town by town, so there was no way to tell whether you had enough spare to upgrade a City into a Great City.",
  changes: [
    "The Towns screen header shows your sedative biota slots in use out of those you hold, how many are spare, and how many Cities that leaves room to become Great Cities (a Great City needs 2 more than a City).",
    "It turns red and says how many slots you are short when your towns need more than you hold.",
    "The Economy panel's biota line shows the same figures, and now appears whenever your towns need biota, even before you hold any."
  ]
};
