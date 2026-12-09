import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const REMOVE_CONFIRM_ENTRY: Omit<ClientChangelogEntry, "createdAt"> = {
  introducedIn: "2026.12.08",
  title: "Remove asks first",
  why: "Remove tore a building down on a single tap, so a mis-tap on \"Remove Palisade (town)\" cost a capital its palisade.",
  changes: [
    "Remove now asks first, naming the building and how long it takes to come down"
  ]
};
