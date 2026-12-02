import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const INTEGRITY_RIBBON_TIP_ENTRY: Omit<ClientChangelogEntry, "createdAt"> = {
  introducedIn: "2026.12.02",
  title: "Integrity drops show under the ribbon",
  why: "An Integrity drop raised an alert card over the map, which got in the way.",
  changes: [
    "A small tip drops down under Integrity in the resource ribbon instead, with the fall and the cause",
    "Tap it for the Integrity panel with weak tiles and holes shown; × closes it, and it hides on its own after 12 seconds on the map"
  ]
};
