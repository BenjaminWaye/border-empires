import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const BIOTA_FIX_BUTTON_ENTRY: Omit<ClientChangelogEntry, "createdAt"> = {
  introducedIn: "2026.12.11",
  title: "Unruly towns say what they're missing and how to fix it",
  why: "An Unruly town said its manpower and Coin were \"0% of the way from a Town's to a City's\", and the fix was buried in the Town bonuses list.",
  changes: [
    "An Unruly town shows how much manpower cap and Coin a day it is missing, with the fix as a gold button: Build Vivarium, research what unlocks it, or go to the nearest biota",
    "A town ready to upgrade into Unruly says what the upgrade would really give, and the fix leads over the upgrade button"
  ]
};
