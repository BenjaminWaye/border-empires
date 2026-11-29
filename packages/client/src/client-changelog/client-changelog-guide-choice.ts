import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const GUIDE_CHOICE_ENTRY: Omit<ClientChangelogEntry, "createdAt"> = {
  introducedIn: "2026.11.28",
  title: "Pick how the guide ends",
  why: "The guide always ended in a fight. New players wanted a calm ending, with fighting optional.",
  changes: [
    "After Diplomacy and the Chronicle, the guide asks: First battle or Grow your town",
    "Grow your town: Expand To several tiles, Garrison land by your town, build a Farm Plot, watch it grow toward City",
    "With no Insurgent camp in reach, the guide suggests Grow your town",
    "Either path finishes the guide. Try the other later from the Guide complete card or Settings > Hints",
    "Already on First battle? You carry on where you were"
  ]
};
