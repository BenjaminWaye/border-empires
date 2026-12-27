import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const TOWNS_UPGRADE_READY_ENTRY: ClientChangelogEntry = {
  introducedIn: "2026.12.27",
  title: "The Towns list shows which towns can upgrade",
  why: "You had to open each town to find out.",
  changes: [
    "A town with the population for its next tier has an upgrade button in the Towns list. Tap it to see the price and any Unruly risk, then confirm.",
    "The button is grey while coin or a FOOD slot is missing; tap it to see which. The header counts how many towns your coin and FOOD slots can upgrade now.",
    "On phones, large populations are shortened so they no longer run over MP, the list starts higher, and the Chronicle count no longer covers its icon."
  ],
  createdAt: 1798360008353
};
