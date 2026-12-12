import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const RECONNECT_STALE_REACH_ENTRY: Omit<ClientChangelogEntry, "createdAt"> = {
  introducedIn: "2026.12.11",
  title: "Dead rival reach clears from your land after a reconnect",
  why: "With every rival beacon gone, your land could still read \"Inside <House> Reach\" with the rival hatch after the game reconnected, until you built a beacon there.",
  changes: [
    "After a reconnect, your own land drops rival reach that no longer covers it, so the hatch and the \"Inside ... Reach\" line match the server"
  ]
};
