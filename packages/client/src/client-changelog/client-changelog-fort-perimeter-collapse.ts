import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const FORT_PERIMETER_COLLAPSE_ENTRY: Omit<ClientChangelogEntry, "createdAt"> = {
  introducedIn: "2026.12.12",
  title: "Fort walls fall when the fort is lost",
  why: "When an Aether Purge or a capture left a fort's tile unclaimed, its perimeter wall on the tiles around it vanished without anything to show it had happened.",
  changes: [
    "When a fort you can see is purged, captured, disabled or goes dormant, its perimeter wall falls: on the 3D map it tips outward and sinks into the ground, on the 2D map it thins and fades",
    "Walls no longer stay standing in 3D after a fort just past the screen edge is lost, or after one of your forts goes dormant",
    "With reduced motion on, the wall simply goes"
  ]
};
