import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const IM_DONE_ENTRY: ClientChangelogEntry = {
  introducedIn: "2026.12.26",
  title: "The manpower orb says what to do next",
  why: "It was hard to tell when a visit was finished, and easy to leave with something undone.",
  changes: [
    "Manpower is now a ring round the orb. Tap the ring or the number for the Manpower panel.",
    "The middle is a button with the next thing to do on your land: tap it to go there. It turns red when you are under attack.",
    "With nothing left it turns gold and says \"I'm done\". Tap it for when to come back, what came of this visit and what happens while you are away.",
    "To leave early, \"I'm done\" is also in the Manpower panel.",
    "Chronicle tabs no longer move when their red number clears."
  ],
  createdAt: 1798318225431
};
