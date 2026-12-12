import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const REFINERY_SHEET_CLOSE_ENTRY: Omit<ClientChangelogEntry, "createdAt"> = {
  introducedIn: "2026.12.12",
  title: "Refinery pickers can always be closed",
  why: "On a phone, a \"Refine at…\" or field picker with several choices pushed its Cancel button below the fold, so there was no visible way to close it.",
  changes: [
    "The refinery pickers have a close ✕ beside the title",
    "Only the list of choices scrolls, so Cancel stays in view"
  ]
};
