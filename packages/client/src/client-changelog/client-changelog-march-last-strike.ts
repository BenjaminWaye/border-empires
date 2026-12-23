import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const MARCH_LAST_STRIKE_ENTRY: ClientChangelogEntry = {
  createdAt: 1798015053396,
  introducedIn: "2026.12.23",
  title: "March results count every step",
  why: "A march's summary left out the open ground it claimed, and could close before its last strike's result arrived.",
  changes: ["Open ground claimed on a march counts, with the manpower it cost", "A march waits a moment for a result still on its way, so its last tile or town is not missed"]
};
