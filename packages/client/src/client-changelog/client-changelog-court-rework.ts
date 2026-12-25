import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const COURT_REWORK_ENTRY: ClientChangelogEntry = {
  createdAt: 1798070796530,
  introducedIn: "2026.12.24",
  title: "The Court is redesigned",
  why: "The shop felt clumsy to buy from, and some items showed an empty frame instead of a picture.",
  changes: [
    "Every item in the Court now has a picture, even before its 3D preview loads or where 3D is unavailable.",
    "The Void Legion set leads the Court, then the Count's title, then looks and crests as cards you can browse.",
    "Each item has its own page with a large preview in your House colour, what it includes, and what you already own.",
    "Buying is clearer: two plain confirmations, a locked button while checkout opens, and plain words if anything goes wrong.",
    "After paying you land on a confirmation page, with Equip now once the item is on your account.",
    "On phones the Court fills the screen and scrolls smoothly."
  ]
};
