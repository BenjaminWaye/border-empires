import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const STARTING_COLOUR_ENTRY: Omit<ClientChangelogEntry, "createdAt"> = {
  introducedIn: "2026.11.30",
  title: "A free colour from the start",
  why: "New players often opened \"Found your first standard\" on a colour too close to another House, and were refused when they pressed Enter the map.",
  changes: [
    "The colour step now starts on a colour no other House is too close to, with its swatch selected",
    "A colour that would be refused is flagged under the picker before you press Enter the map"
  ]
};
