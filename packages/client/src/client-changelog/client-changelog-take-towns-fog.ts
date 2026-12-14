import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const TAKE_TOWNS_FOG_ENTRY: ClientChangelogEntry = {
  createdAt: 1797195993786, // Date.now() captured once for this entry.
  introducedIn: "2026.12.13",
  title: "Take towns goes after towns you've seen",
  why: "A flag on Take towns next to an Insurgent town a few tiles away said no enemy town was in sight and never moved: your land only sees one tile past its edge, so the town sat in the fog.",
  changes: [
    "Take towns now goes after enemy towns you remember in the fog, and crosses the fog to reach them. Towns you have never seen, or that changed hands since you looked, don't count",
    "Insurgent towns count for Take towns even when no Insurgent land touches yours, as long as the flag can reach them. One across water no longer stops it digging into a House it can reach"
  ]
};
