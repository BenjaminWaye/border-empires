import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const FIRST_SESSION_NUDGES_ENTRY: Omit<ClientChangelogEntry, "createdAt"> = {
  introducedIn: "2026.11.30",
  title: "Manpower bonus and Manufactory pointers",
  why: "Manpower above capacity read as \"Reserve\" that \"adds nothing\", and players short of coin weren't pointed at the Manufactory.",
  changes: [
    "Manpower above capacity now reads \"Bonus · refill resumes below\" your capacity, in the Manpower panel, the orb and Ahead",
    "Short of coin for a Manifest or a build, a \"Manufactory +10 each\" link opens a town that can take one",
    "It shows only when you can build a Manufactory now: an open plot, a free FOOD slot and the manpower for it"
  ]
};
