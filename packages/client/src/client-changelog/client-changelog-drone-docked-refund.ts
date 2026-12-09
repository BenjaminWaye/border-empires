import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const DRONE_DOCKED_REFUND_ENTRY: Omit<ClientChangelogEntry, "createdAt"> = {
  introducedIn: "2026.12.08",
  title: "Server updates return a drone's charges",
  why: "A server update mid-flight brought the scout drone home with no report, and the charges it spent stayed spent.",
  changes: [
    "A drone brought home by a server update gets its charges back"
  ]
};
