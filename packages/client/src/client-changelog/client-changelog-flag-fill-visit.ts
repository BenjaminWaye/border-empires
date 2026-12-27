import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const FLAG_FILL_VISIT_ENTRY: ClientChangelogEntry = {
  introducedIn: "2026.12.27",
  title: "Big reserves fill muster flags faster",
  why: "Flags filled at the same speed for every House, so 11,000 manpower took an hour to commit.",
  changes: [
    "From 4,000 manpower (your cap or what you have banked, whichever is larger), flags fill faster the more you have.",
    "A full manpower pool can now be staged in about 20 minutes. A landing reserve above your cap takes longer. Below 4,000 nothing changes.",
    "It applies to every House, and attacks cost the same as before."
  ],
  createdAt: 1798380390258
};
