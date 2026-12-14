import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const SIPHON_DRAIN_ENTRY: ClientChangelogEntry = {
  createdAt: 1797285101253,
  introducedIn: "2026.12.14",
  title: "Siphoned land shows where it drains to",
  why: "A siphoned tile showed a flat red cross that read as broken and floated over 3D buildings.",
  changes: [
    "Siphoned tiles show a slow crimson-and-teal whirl on the ground.",
    "A tether runs from the drained land to the Aether Tower taking it."
  ]
};
