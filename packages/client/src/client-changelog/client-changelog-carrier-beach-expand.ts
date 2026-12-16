import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const CARRIER_BEACH_EXPAND_ENTRY: ClientChangelogEntry = {
  createdAt: 1797284918807, // Date.now() captured once for this entry.
  introducedIn: "2026.12.14",
  title: "Troop carriers on every sea crossing",
  why: "The troop carrier only sailed when a crossing landed on the far dock itself.",
  changes: [
    "Crossings that land on a beach beside the far dock now sail the troop carrier and unload ashore",
    "Expanding onto unclaimed land across the sea shows the troop carrier too, unopposed",
    "Muster flag expands across the sea show the carrier as well"
  ]
};
