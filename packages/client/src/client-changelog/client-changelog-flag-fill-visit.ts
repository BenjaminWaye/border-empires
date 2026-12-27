import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const FLAG_FILL_VISIT_ENTRY: ClientChangelogEntry = {
  introducedIn: "2026.12.27",
  title: "Big reserves fill muster flags faster",
  why: "Flags filled at the same speed for every House, so 11,000 manpower took an hour to commit.",
  changes: [
    "From 4,000 manpower (your cap or what you have banked, whichever is larger), flags fill faster the more you have.",
    "Any House can now stage its whole reserve in about 20 minutes. Below 4,000 nothing changes.",
    "It applies to every House, and attacks cost the same as before."
  ],
  createdAt: 1798380390258
};
