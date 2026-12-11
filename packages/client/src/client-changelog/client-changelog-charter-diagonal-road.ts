import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const CHARTER_DIAGONAL_ROAD_ENTRY: Omit<ClientChangelogEntry, "createdAt"> = {
  introducedIn: "2026.12.11",
  title: "Road charges count diagonal steps",
  why: "Trains ran all the way between a Road charge's two towns, but the charge stayed unfulfilled because the road stepped diagonally between garrisoned tiles somewhere along the way.",
  changes: [
    "A Road charge is fulfilled by the same garrisoned land the trains run on: tiles that touch only at a corner now join the road",
    "Frontier land still breaks the road; it must be garrisoned"
  ]
};
