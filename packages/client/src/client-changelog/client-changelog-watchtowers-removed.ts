import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const WATCHTOWERS_REMOVED_ENTRY: ClientChangelogEntry = {
  createdAt: 1798038247942,
  introducedIn: "2026.12.23",
  title: "Watchtower sites are gone from the map",
  why: "The small brass Watchtower sites were a leftover that the game no longer uses. Waystations, scout drones and Relay Beacons cover scouting.",
  changes: [
    "Watchtower sites no longer appear on the map, the minimap or in scout drone reports, in 2D or 3D",
    "Watchtowers already on your map, including ones you remember under fog, are removed. Nothing you own or have earned changes",
    "The Watchtower Engine natural wonder is a different thing and stays as it was"
  ]
};
