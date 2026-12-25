import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const SWORN_HOUSES_MAY_FIGHT_ENTRY: ClientChangelogEntry = {
  createdAt: 1798223662706,
  introducedIn: "2026.12.25",
  title: "Your sworn Houses may fight each other",
  why: "An AI House at war with one of your allies used to refuse to swear fealty to you.",
  changes: [
    "Demand fealty now works on an AI House that is fighting one of your allies, if it would otherwise swear.",
    "It still won't be your liege until that war goes quiet."
  ]
};
