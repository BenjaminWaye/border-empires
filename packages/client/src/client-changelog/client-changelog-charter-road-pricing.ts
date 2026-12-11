import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const CHARTER_ROAD_PRICING_ENTRY: Omit<ClientChangelogEntry, "createdAt"> = {
  introducedIn: "2026.12.11",
  title: "Road charge difficulty follows the real road",
  why: "Road charges now count diagonal steps, so two towns that lie diagonally apart need a much shorter road than their difficulty (◆) said, and paid more than the work.",
  changes: [
    "A newly dealt Road charge (Charter of Passage) weighs the fewest road steps between its towns, diagonal steps included",
    "Charges you were already dealt keep their difficulty and pay"
  ]
};
