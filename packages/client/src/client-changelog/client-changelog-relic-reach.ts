import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const RELIC_REACH_ENTRY: ClientChangelogEntry = {
  introducedIn: "2026.12.15",
  createdAt: 1797368713437,
  title: "Relics make their own reach",
  why: "A relic captured outside your reach couldn't be garrisoned, so it stayed dormant until a beacon or town reached it.",
  changes: [
    "A garrisoned relic gives you reach over its whole site, like a dock, even inside a rival's reach",
    "You can garrison a relic outside your reach, like a town or dock",
    "AI Houses garrison their captured relics outside their reach too"
  ]
};
