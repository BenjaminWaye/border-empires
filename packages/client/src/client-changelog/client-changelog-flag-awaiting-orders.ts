import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const FLAG_AWAITING_ORDERS_ENTRY: Omit<ClientChangelogEntry, "createdAt"> = {
  introducedIn: "2026.12.09",
  title: "Flags say when they need new orders",
  why: "A flag that took its target went back to Hold with no word and kept drawing manpower.",
  changes: [
    "A flag that took its march target or cleared its area shows \"Awaiting orders\" and is listed under Needs you",
    "It keeps holding its manpower until you give it new orders or Clear it",
    "The Activity feed says when a march takes its target"
  ]
};
