import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const AI_ECONOMIC_ASCENDANCY_ENTRY: ClientChangelogEntry = {
  createdAt: 1797783266739,
  introducedIn: "2026.12.20",
  title: "AI Houses chase Economic Ascendancy",
  why: "An AI House aiming for Economic Ascendancy stopped building coin once its income looked healthy, far short of the majority of the map's income the win needs.",
  changes: [
    "An AI House on the Economic Ascendancy path now builds Manufactories, Clearing Houses and Trade Nexuses ahead of manpower buildings until it wins.",
    "It still feeds a starving town first, and still fights when at war."
  ]
};
