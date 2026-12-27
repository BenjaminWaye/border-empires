import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const GOALS_IN_AHEAD_ENTRY: ClientChangelogEntry = {
  introducedIn: "2026.12.27",
  title: "Your charges in Ahead, and clearer warnings",
  why: "Some players took weeks to find their House Charges, or lost a building no warning had named.",
  changes: [
    "The Chronicle's Ahead tab lists your kept House Charges and their progress. Tap one to open Charges",
    "The attack warning names the town, AFC or building you lose with the launch tile if beaten back",
    "A Manifest you can't afford yet shows about when you can, such as \"about Sun 06:00\"",
    "After more than a day away, the Chronicle says how long you were gone, and marks what covers only the last 24 hours",
    "Clear nearby says it works while you are away, until the flag is 2 days old",
    "A scout stop moved by range says the range counts from your nearest AFC"
  ],
  createdAt: 1798380516173
};
