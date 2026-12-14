import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const POLAR_ICE_CAP_ENTRY: Omit<ClientChangelogEntry, "createdAt"> = {
  introducedIn: "2026.12.14",
  why: "The poles were 22 solid rows of identical mountain peaks.",
  title: "Snowfields at the poles",
  changes: ["From the next season, the poles are snow land you can claim, crossed by white mountain ridges with passes between them."]
};
