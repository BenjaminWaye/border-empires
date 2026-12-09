import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const GALAXY_BUTTON_ENTRY: Omit<ClientChangelogEntry, "createdAt"> = {
  introducedIn: "2026.12.08",
  title: "Switch sectors without a Planet",
  why: "Only Dukes could reach the Sector Map in game, so a player invited to a hosted sector had no way back to the Imperial Sector, and nothing said that zooming out of Space View leads there.",
  changes: [
    "In a hosted sector as well as the Imperial Sector? A galaxy button opens the Sector Map to switch between them",
    "Space View's strategic map says when zooming out further opens the Sector Map",
    "The Sector Map opens on the sector you are in, with Return to jump back in"
  ]
};
