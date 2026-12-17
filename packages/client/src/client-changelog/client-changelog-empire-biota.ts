import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const EMPIRE_BIOTA_ENTRY: ClientChangelogEntry = {
  createdAt: 1797370513851,
  introducedIn: "2026.12.15",
  title: "See how much sedative biota you have",
  why: "Biota was only shown town by town, so there was no way to tell whether you had enough spare to upgrade a City into a Great City.",
  changes: [
    "The Towns screen header shows your sedative biota empire-wide: how many slots are spare, or how many your towns are missing (in red).",
    "The Economy panel's biota line shows the same, and now appears whenever your towns need biota, even before you hold any."
  ]
};
