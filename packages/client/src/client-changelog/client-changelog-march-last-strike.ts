import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const MARCH_LAST_STRIKE_ENTRY: ClientChangelogEntry = {
  createdAt: 1798015053396,
  introducedIn: "2026.12.23",
  title: "March results count the last strike",
  why: "A march's summary could close before its last strike's result arrived, leaving out that tile, its manpower or a town.",
  changes: ["A march waits a moment for a result still on its way", "Towns and AFCs taken on a march are always counted"]
};
