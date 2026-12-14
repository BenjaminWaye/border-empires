import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const AI_PALISADES_ENTRY: ClientChangelogEntry = {
  createdAt: 1797269794904,
  introducedIn: "2026.12.14",
  title: "AI Houses fortify threatened borders",
  why: "An AI House losing land to a stronger neighbour kept building economy and never raised a defence.",
  changes: [
    "An AI House facing a stronger neighbour, or one that has taken its land in the last 4 hours, now builds Palisades on its exposed garrisons, or Forts once it has the tech.",
    "While threatened it may spend its war reserve on these defences, and it fortifies before building economy."
  ]
};
