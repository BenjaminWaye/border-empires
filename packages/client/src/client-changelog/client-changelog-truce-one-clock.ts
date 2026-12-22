import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const TRUCE_ONE_CLOCK_ENTRY: ClientChangelogEntry = {
  createdAt: 1797889970988,
  introducedIn: "2026.12.21",
  title: "One truce clock",
  why: "One truce offer showed three different times: the hours offered in the Chronicle, a countdown in the offer dock that a reload restarted, and the device clock in Diplomacy. The 48h cap only showed once Extend greyed out.",
  changes: [
    "The offer dock, Diplomacy and the Chronicle show the same time left on a truce offer, on the server's clock",
    "An open truce offer in the Chronicle reads like \"12h · 3h 50m left\"",
    "A truce's deal screen says the 48h cap, how many more hours can be added, and that a new truce can be offered once it ends"
  ]
};
