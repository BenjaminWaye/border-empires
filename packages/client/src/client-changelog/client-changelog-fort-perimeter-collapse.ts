import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const FORT_PERIMETER_COLLAPSE_ENTRY: Omit<ClientChangelogEntry, "createdAt"> = {
  introducedIn: "2026.12.12",
  title: "Fort walls fall when the fort is lost",
  why: "When an Aether Purge or a capture left a fort's tile unclaimed, its perimeter wall on the tiles around it vanished without anything to show it had happened.",
  changes: [
    "The perimeter wall around a fort that is purged, captured or disabled now tips outward and sinks into the ground",
    "Works on both the 3D and 2D maps; with reduced motion on, the wall simply goes"
  ]
};
