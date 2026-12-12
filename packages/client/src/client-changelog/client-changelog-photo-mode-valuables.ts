import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const PHOTO_MODE_VALUABLES_ENTRY: Omit<ClientChangelogEntry, "createdAt"> = {
  introducedIn: "2026.12.12",
  title: "Daily war clips speed past quiet fronts",
  why: "The Sector's daily clip spent as long on fronts where only empty land changed hands as on fronts where towns fell or buildings went up.",
  changes: ["Photo mode can list the towns, buildings and resources in frame, so the clip plays fronts where none changed hands or went up at double speed"]
};
