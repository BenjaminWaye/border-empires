import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const CLAIM_PLATE_UNDER_STRUCTURES_ENTRY: ClientChangelogEntry = {
  createdAt: 1797284654236,
  introducedIn: "2026.12.14",
  title: "Claims no longer paint over what stands on the tile",
  why: "While a tile was being claimed, its claim colour covered everything on it, such as a dock's landing slipway.",
  changes: [
    "3D map: off hills, a claim's colour now lies on the ground, so slipways, trees and units on the tile stay in front of it."
  ]
};
