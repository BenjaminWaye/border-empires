import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const RECONNECT_DROPPED_ORDERS_ENTRY: ClientChangelogEntry = {
  createdAt: 1797284196511,
  introducedIn: "2026.12.14",
  title: "Orders no longer lost after a reconnect",
  why: "After a reconnect, an expand or attack could be mistaken for an earlier order and silently dropped.",
  changes: ["An order that reuses an earlier order's number is now kept and carried out instead of dropped."]
};
