import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const RUN16_ENTRY: ClientChangelogEntry = {
  createdAt: 1798659653427,
  introducedIn: "2026.12.30",
  title: "Prices that say what they leave you",
  why: "A neighbour's 1 coin truce could leave a new House one coin short of its first Manifest, with no warning.",
  changes: [
    "A neighbour's offer says how much coin it leaves you when you could no longer pay for your next Manifest.",
    "A House that landed just before a server restart can install base upgrades again."
  ]
};
