import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const OPEN_SECTOR_GALAXY_CREDIT_ENTRY: Omit<ClientChangelogEntry, "createdAt"> = {
  introducedIn: "2026.12.04",
  title: "Open hosted sectors count in the galaxy",
  why: "Winning a hosted sector earned nothing in the galaxy, so it did not feel like a real Sector of the Imperium.",
  changes: [
    "Win an open hosted sector and its world becomes your Planet, with a Sector number",
    "Its other Houses get Outposts and Stipends as in the public contest",
    "Private hosted sectors still earn no Planet, Outpost or Stipend"
  ]
};
