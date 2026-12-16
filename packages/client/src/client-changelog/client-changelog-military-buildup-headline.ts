import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const MILITARY_BUILDUP_HEADLINE_ENTRY: Omit<ClientChangelogEntry, "createdAt"> = {
  introducedIn: "2026.12.10",
  title: "Daily headlines: Military Buildup replaces Bloodiest Battle",
  why: "Bloodiest Battle always pointed at the highest-level fort in play, and Fealty Sworn repeated the same oath every day.",
  changes: [
    "New Military Buildup headline: the empire that finished the most fortifications and siege works today",
    "Bloodiest Battle is gone",
    "Fealty Sworn appears only on a day a House actually swore fealty"
  ]
};
