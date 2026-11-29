import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const F15_R4_TOWN_COIN_ENTRY: Omit<ClientChangelogEntry, "createdAt"> = {
  introducedIn: "2026.11.29",
  title: "Captured towns show their Coin",
  why: "A captured town that went short of FOOD read Coin +0/day after it was fed again, though it was earning, and the Towns list disagreed with Economy.",
  changes: [
    "A captured town shows its real Coin per day once it is fed",
    "Economy shows domain town bonuses as their own line, so Towns matches the Towns list"
  ]
};
