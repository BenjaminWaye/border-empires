import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const AI_ECONOMIC_ASCENDANCY_ENTRY: ClientChangelogEntry = {
  createdAt: 1797783266739,
  introducedIn: "2026.12.20",
  title: "AI Houses chase Economic Ascendancy",
  why: "An AI House aiming for Economic Ascendancy stopped building coin once its income looked healthy, far short of the majority of the map's income the win needs.",
  changes: [
    "An AI House on the Economic Ascendancy path now builds Manufactories, Clearing Houses and Trade Nexuses ahead of most manpower buildings, and keeps doing so while it holds the win condition.",
    "It still feeds a starving town first, still fixes a badly short manpower supply, and still fights when at war.",
    "AI Houses no longer build Ancillary Depots, which only raised a manpower cap they had no use for and took a food slot."
  ]
};
