import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const IM_DONE_ENTRY: ClientChangelogEntry = {
  introducedIn: "2026.12.26",
  title: "\"I'm done\" on the manpower orb",
  why: "It was hard to tell when a visit was finished, and easy to leave with something undone.",
  changes: [
    "A lamp on the manpower orb lights when nothing is left to do.",
    "Press it early and it shows up to three things you can do now. You can leave anyway.",
    "It then says when to come back, what came of this visit and what happens while you are away.",
    "Chronicle tabs no longer move when their red number clears."
  ],
  createdAt: 1798318225431
};
