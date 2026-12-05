import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const OPEN_SECTOR_LANDING_ENTRY: Omit<ClientChangelogEntry, "createdAt"> = {
  introducedIn: "2026.12.04",
  title: "Open hosted sectors take anyone",
  why: "Every hosted sector needed an invite and refused guests, so a sector funded for the public could not fill up.",
  changes: [
    "An open hosted sector lets anyone land without an invite, guests included",
    "Private hosted sectors still admit only invited players"
  ]
};
