import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const WHOLE_ABSENCE_ENTRY: ClientChangelogEntry = {
  introducedIn: "2026.12.27",
  title: "Your return report covers the whole time you were away",
  why: "The activity list reaches back 24 hours, so after a few days away most of what happened was missing.",
  changes: [
    "After more than a day away, the Chronicle shows your land and towns when you left and now.",
    "It names the three Houses that took the most tiles from you since."
  ],
  createdAt: 1798381064016
};
