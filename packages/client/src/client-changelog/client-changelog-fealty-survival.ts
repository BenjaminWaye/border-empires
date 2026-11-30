import type { ClientChangelogEntry } from "./client-changelog-data.js";

// Owner decision 2026-11-30: AI Houses weigh survival against ambition before swearing fealty.
export const FEALTY_SURVIVAL_ENTRY: ClientChangelogEntry = {
  introducedIn: "2026.11.30",
  createdAt: 1796034624000,
  title: "AI Houses kneel to survive",
  why: "AI Houses refused fealty to any realm near Diplomatic Dominance unless they were its largest House, a rule that no longer decides who wins.",
  changes: [
    "Demand an AI House's fealty near Dominance and it weighs your threat on its border against its own shot at winning",
    "An AI House losing a war to you may swear fealty to you for nothing",
    "An AI House takes any House's fealty, whatever the size of that House's realm",
    "Refusals and broken oaths give the real reason"
  ]
};
