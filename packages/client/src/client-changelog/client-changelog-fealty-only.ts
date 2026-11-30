import type { ClientChangelogEntry } from "./client-changelog-data.js";

// Owner decision 2026-11-29: no alliances between equals.
export const FEALTY_ONLY_ENTRY: ClientChangelogEntry = {
  introducedIn: "2026.11.29",
  createdAt: 1795987813654,
  title: "Every bond is fealty",
  why: "No House treats another as an equal: every bond has one liege and one sworn House.",
  changes: [
    "Toward any House, the deal screen offers Swear fealty (they become your liege) and Demand fealty (you become theirs)",
    "AI Houses price each side: a much bigger House won't swear fealty to a small one, and a bigger one asks tribute",
    "Bonds made before today keep a liege chosen once, by size, and it never changes",
    "Diplomatic Dominance goes to the realm's top liege, the House sworn to no one, not to its largest House",
    "Diplomacy, the feed, the Chronicle, profiles and victory text speak of fealty, liege and realm"
  ]
};
