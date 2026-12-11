import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const COURT_SHOP_ENTRY: Omit<ClientChangelogEntry, "createdAt"> = {
  introducedIn: "2026.12.11",
  title: "The Court: rise to Count",
  why: "The shop sat at the bottom of Settings and listed item names without saying what you get.",
  changes: [
    "Open it with Rise to Count on your own empire's profile, or Claim a title beside your name on the contest roster",
    "It shows the gilded standard and the Lancet guard next to the plain looks, and the title on your own House name",
    "The consent boxes come on a second step, after you choose to become a Count",
    "Counts see the title on their own profile",
    "Staging web only for now"
  ]
};
