import type { ClientChangelogEntry } from "./client-changelog-data.js";

// No price or shop link here: the changelog is shown in the apps too, which
// show no prices or ways to buy (docs/gdd.md §8).
export const PAID_CRESTS_ENTRY: ClientChangelogEntry = {
  createdAt: 1797371535715,
  introducedIn: "2026.12.15",
  title: "Eight new House crests, and a crest picker that scrolls on phones",
  why: "Houses asked for grander crests, and on a phone the Edit Name, Colour & Crest dialog would not scroll unless a swipe began on a button.",
  changes: [
    "New crests: Phoenix, Dragon, Dire wolf, Sun lion, Eclipse, Orrery, Storm cog and Ouroboros. Once on your account they show in the crest picker, on your emblem and stitched on your muster flags.",
    "The Edit Name, Colour & Crest dialog now scrolls from anywhere on a phone, and a tap outside it closes it.",
    "The crest picker no longer has a small scroll box of its own inside the dialog."
  ]
};
