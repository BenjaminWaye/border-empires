import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const POLAR_ICE_CAP_ENTRY: Omit<ClientChangelogEntry, "createdAt"> = {
  introducedIn: "2026.12.14",
  why: "The polar mountains at the top and bottom of the map drew as 22 rows of identical peaks.",
  title: "Polar ice caps",
  changes: ["The poles are now an ice cap ringed by a snowy ridge, on the 2D and 3D maps. They are still impassable mountains."]
};
