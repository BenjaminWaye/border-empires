import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const GUIDE_CHARGES_ENTRY: ClientChangelogEntry = {
  createdAt: 1798583260000,
  introducedIn: "2026.12.29",
  title: "The guide helps you pick your House charges",
  why: "You have a day to choose which sealed charges to keep, and the guide never mentioned them.",
  changes: [
    "After Manpower, the guide points you to your sealed charges and stays up while you pick which 2 to keep.",
    "Happy with the 2 already marked Kept? Close the cards and the guide moves on."
  ]
};
