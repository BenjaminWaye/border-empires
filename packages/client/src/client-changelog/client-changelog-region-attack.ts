import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const REGION_ATTACK_ENTRY: ClientChangelogEntry = {
  introducedIn: "2026.12.29",
  title: "Region attacks go all the way in",
  why: "Attack Connected Region only attacked the tiles beside your land, then stopped without a word.",
  changes: [
    "Attack Connected Region, and attacks on several selected tiles, carry on inward as your front moves.",
    "They stop at a truce, when your manpower runs out, or when you cancel, and never retry a tile that beat you back.",
    "When one ends, it says how many tiles you took and from which House, and why it stopped.",
    "A flag that finished its march says it took its target."
  ],
  createdAt: 1798533343643
};
