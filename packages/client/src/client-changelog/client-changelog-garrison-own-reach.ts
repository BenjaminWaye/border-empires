import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const GARRISON_OWN_REACH_ENTRY: Omit<ClientChangelogEntry, "createdAt"> = {
  introducedIn: "2026.12.12",
  title: "Only towns, docks and AFCs garrison outside your reach",
  why: "A captured Hydrogarden outside your border could still be garrisoned, so the food warning's Garrison button sent troops to a farm beyond your reach.",
  changes: [
    "Outside your reach, only towns, docks, AFCs and Relay Beacons can be garrisoned: they make their own reach",
    "A captured fort, observatory or Hydrogarden outside your reach stays frontier until your reach covers it",
    "Inside your reach, captured buildings still garrison themselves as before",
    "The food warning's Garrison button now picks only grain or fish you can garrison"
  ]
};
