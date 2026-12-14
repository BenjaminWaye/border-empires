import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const SIPHON_DRAIN_ENTRY: ClientChangelogEntry = {
  createdAt: 1797285101253,
  introducedIn: "2026.12.14",
  title: "Siphoned land crackles with electricity",
  why: "A siphoned tile showed a flat red cross that read as broken and floated over 3D buildings.",
  changes: [
    "Sparks crackle across every siphoned tile.",
    "A current runs along the ground from each siphoned tile to the Aether Tower taking it."
  ]
};
