import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const BIOTA_FIX_BUTTON_ENTRY: Omit<ClientChangelogEntry, "createdAt"> = {
  introducedIn: "2026.12.11",
  title: "Unruly towns say what they're missing and how to fix it",
  why: "An Unruly town said its manpower and Coin were \"0% of the way from a Town's to a City's\", never said what the biota is or where to find it, and buried the fix in the Town bonuses list.",
  changes: [
    "Luxury biota is now called Sedative biota: what large towns are kept calm with",
    "An Unruly town leads with how much sedative biota it needs and how much manpower cap and Coin a day it is missing, counting its buildings",
    "It explains what sedative biota is, and a button shows your biota or the nearest you have seen on the map (or the Resources view when you have seen none)",
    "The next step is a gold button: Build Vivarium, research what unlocks it, or go to a biota site",
    "A town ready to upgrade into Unruly says whether the upgrade would give less than it does now, and the fix leads over the upgrade button"
  ]
};
