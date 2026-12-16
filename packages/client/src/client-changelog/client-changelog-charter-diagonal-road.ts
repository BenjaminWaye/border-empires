import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const CHARTER_DIAGONAL_ROAD_ENTRY: Omit<ClientChangelogEntry, "createdAt"> = {
  introducedIn: "2026.12.11",
  title: "Road charges count diagonal steps",
  why: "Trains could run all the way between a Road charge's two towns while the charge stayed unfulfilled, because the road stepped diagonally between garrisoned tiles somewhere along the way.",
  changes: [
    "A Road charge (Charter of Passage) now joins garrisoned tiles the way trains and Longest Road do: tiles that touch only at a corner join the road",
    "Frontier land still breaks the road; it must be garrisoned"
  ]
};
