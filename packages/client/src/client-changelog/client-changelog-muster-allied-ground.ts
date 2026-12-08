import type { ClientChangelogEntry } from "./client-changelog-data.js";

// Split out of client-changelog-dec-04.ts, which is at its line limit.
export const MUSTER_ALLIED_GROUND_ENTRY: Omit<ClientChangelogEntry, "createdAt"> = {
  introducedIn: "2026.12.07",
  title: "Raise muster flags on your ally's land",
  why: "You could only stage troops on your own tiles, even where an ally's land was the front.",
  changes: [
    "Tap an ally's tile that connects to your land, directly or through more of your allies' land, to Stage Muster there",
    "Attacks and claims from that flag still launch from your own tiles; Advance and March walk through allied land to reach them",
    "Only you can change your flag; your ally can send it home from their land, and it also clears if the alliance ends or the link to your land is cut. Its troops return to your pool"
  ]
};
