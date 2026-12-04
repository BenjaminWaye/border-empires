import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const SECTOR_ORDER_VISIBILITY_ENTRY: Omit<ClientChangelogEntry, "createdAt"> = {
  introducedIn: "2026.12.04",
  title: "Open or private hosted sectors",
  why: "Every hosted sector was private, so a funded sector could not bring in players from outside the host's friends.",
  changes: [
    "Hosting a sector asks who can land: Open (preselected) or Private, which can't be changed later",
    "Open: on the galaxy map, anyone can land, guests too, and the winner's world counts in the galaxy",
    "My sectors says whether anyone can land in each sector or it is invite only"
  ]
};
