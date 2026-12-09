import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const ACCEPTED_ORDERS_ENTRY: Omit<ClientChangelogEntry, "createdAt"> = {
  introducedIn: "2026.12.09",
  title: "Orders and unlocks show on the map",
  why: "Attacks, claims and flag orders went through with no sign they had, and the Colonial Charter's free Incubation Engines landed dormant with no word why.",
  changes: [
    "Once the server accepts it, the tile says \"Attack sent\", \"Expanding\", \"Flag raised\" or \"Flag disbanded\"",
    "A docked AFC Module, the Colonial Charter's free Incubation Engines and your first Umbrite get a marker on the map",
    "A dormant building says what it needs (\"Needs a Food slot\") on its tile and in a Dormant list on its town's screen"
  ]
};
