import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const AFC_FRONTIER_BUILD_ENTRY: ClientChangelogEntry = {
  createdAt: 1797368571242,
  introducedIn: "2026.12.15",
  title: "Build AFC on frontier land",
  why: "A new AFC could only go on garrisoned land, so a fresh frontier tile had to finish garrisoning before you could build there.",
  changes: [
    "Build AFC now works on frontier land you own, as a replacement AFC already did. The tile is garrisoned as the AFC lands.",
    "Land still in a capture hold can't take an AFC yet.",
    "If that land, or land around it, was still being garrisoned, the garrison's manpower is handed back when the AFC lands."
  ]
};
