import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const SURVEY_VIEW_PHONE_ENTRY: Omit<ClientChangelogEntry, "createdAt"> = {
  introducedIn: "2026.12.10",
  title: "Clue View shows the map on phones",
  why: "On a phone, View on a resource clue in the Chronicle moved the map behind the Chronicle sheet, so the area couldn't be seen.",
  changes: ["View now steps the Chronicle aside, as Show does, with a bar to go back"]
};
