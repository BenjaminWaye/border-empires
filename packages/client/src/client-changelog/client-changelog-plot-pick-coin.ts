import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const PLOT_PICK_COIN_ENTRY: ClientChangelogEntry = {
  createdAt: 1798238053169,
  introducedIn: "2026.12.25",
  title: "See what town buildings give before you build",
  why: "Choosing how many Manufactories to build showed the price but not the coin, and a batch could fail with \"slots are busy\".",
  changes: [
    "Picking plots now shows the town's coin before and after, and it updates as you move the slider.",
    "Buildings such as Ancillary Depots show their total bonus the same way.",
    "Builds beyond your free development slots now wait in the queue instead of failing."
  ]
};
