import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const BOMBARD_RAZES_BEACON_ENTRY: ClientChangelogEntry = {
  createdAt: 1798239225280,
  introducedIn: "2026.12.25",
  title: "Sky Dock bombardment destroys Relay Beacons",
  why: "A bombardment made the land unclaimed but left the Relay Beacon standing on it, unlike a capture or an Aether Lance.",
  changes: [
    "A Relay Beacon on a tile your bombardment hits is now destroyed and leaves a burning wreck",
    "Siege structures and anything still under construction on a hit tile are destroyed too. A fort being upgraded drops back to its old tier. Towns and other finished buildings still stand"
  ]
};
