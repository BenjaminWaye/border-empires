import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const FRONTIER_DASHES_ENTRY: ClientChangelogEntry = {
  createdAt: 1797275456086,
  introducedIn: "2026.12.14",
  title: "Bolder frontier dashes",
  why: "Zoomed out, frontier stripes shrank to hairlines and faded into a flat tint.",
  changes: [
    "Frontier is drawn as bold diagonal dashes that stay the same size on screen: they grow and spread out as you zoom out.",
    "A claim draws in the same dashes, so a finished claim matches the frontier around it."
  ]
};
