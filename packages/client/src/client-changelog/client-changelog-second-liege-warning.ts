import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const SECOND_LIEGE_WARNING_ENTRY: ClientChangelogEntry = {
  createdAt: 1797971311311,
  introducedIn: "2026.12.22",
  title: "A warning before a second liege",
  why: "Accepting a House's demand for fealty while already sworn gave you a second liege without a word.",
  changes: [
    "A demand for fealty names the liege you already serve",
    "Accept then asks for a second tap, on the map and in Diplomacy"
  ]
};
