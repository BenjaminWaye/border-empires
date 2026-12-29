import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const FIRST_WIN_ENTRY: ClientChangelogEntry = {
  createdAt: 1798552996262,
  introducedIn: "2026.12.29",
  title: "A camp taken looks like a win",
  why: "The march's own summary covered the victory on the same tile.",
  changes: [
    "A march that takes an Insurgent camp, a town or an AFC ends on a gold plate naming the prize and its coin.",
    "A build short of a Crystal, Titanium or Umbrite slot links to the building that supplies one, e.g. \"Aether Condenser in Ashford\".",
    "The Aether Condenser, Umbrite Works and Titanium Works list the slot they give instead of an amount per day.",
    "The red Under attack banner names a town you lost.",
    "Swearing fealty from an envoy's card takes a second tap, so a stray one can't bind you.",
    "The guide's manpower gauge step is done once the gauge has explained itself.",
    "A Manifest says when the power it unlocks is cast from an Aether Tower.",
    "Since you last looked: names a camp or town you took, and says how far short a march stopped and what the fighting cost.",
    "Trade Nexus: the build screen shows which towns are linked and the coin it adds."
  ]
};
