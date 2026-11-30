import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const DRONE_REFILL_ON_TOWN_ENTRY: Omit<ClientChangelogEntry, "createdAt"> = {
  introducedIn: "2026.11.30",
  title: "Finding a town refills your scout drone",
  why: "Scout drone charges ran out within minutes, then the next one was hours away.",
  changes: [
    "Each town you see for the first time this Sector Contest gives back one drone charge, up to the maximum",
    "Each town pays once; towns in sight when you land don't count",
    "A \"+1 drone · Town found\" notice shows when it happens, and \"+1\" flashes on the Explore button",
    "The scout report marks the towns that gave a charge: \"+1 charge\""
  ]
};
