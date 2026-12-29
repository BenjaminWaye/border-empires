import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const FIRST_WIN_ENTRY: ClientChangelogEntry = {
  createdAt: 1798552996262,
  introducedIn: "2026.12.29",
  title: "A camp taken looks like a win",
  why: "The march's own summary covered the victory on the same tile.",
  changes: [
    "A march that takes an Insurgent camp or an AFC ends on a gold plate naming the prize and its coin.",
    "Swearing fealty from an envoy's card takes a second tap, so a stray one can't bind you.",
    "The guide's manpower gauge step is done once the gauge has explained itself.",
    "A Manifest says when the power it unlocks is cast from an Aether Tower."
  ]
};
