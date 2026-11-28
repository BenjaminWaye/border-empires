import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const INSURGENT_FIXES_ENTRY: Omit<ClientChangelogEntry, "createdAt"> = {
  introducedIn: "2026.11.28",
  title: "Insurgents explained, and claims draw in stripe by stripe",
  why: "Tapping the Insurgents' name opened an empty empire profile, a camp that took one of your tiles struck again 15 seconds later, taking Insurgent land showed no soldiers, and a claimed tile filled in as a plain square that looked nothing like the striped frontier it became.",
  changes: [
    "Tapping the Insurgents' name now explains who they are, how their camps fight and how to beat them",
    "An Insurgent camp now holds its ground for a minute after every attack, as it already did after expanding",
    "Taking undefended frontier, including Insurgent land, now sends your two soldiers out to claim it, just like expanding into neutral land",
    "A tile being claimed now draws in its frontier stripes one line at a time, starting from the side your soldiers come from, on both the 3D and 2D maps"
  ]
};
