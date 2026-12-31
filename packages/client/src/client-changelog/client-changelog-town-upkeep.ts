import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const TOWN_UPKEEP_ENTRY: ClientChangelogEntry = {
  createdAt: 1798666320000,
  introducedIn: "2026.12.30",
  title: "Towns cost coin until you build them up",
  why: "A town paid coin from the moment you took it, so there was little reason to develop one.",
  changes: [
    "A town makes no coin until it has a working coin building: a Manufactory, a Trade Nexus or works selling off their slot. Its manpower still comes at once.",
    "Every garrisoned town costs coin a day: Town 2, City 6, Great City 18, Monumental City 36. Together never more than half of what your House earns.",
    "Every House has the Industrial Tooling Manifest from the start, so you can build a Manufactory right away. It does not raise the price of your next Manifest.",
    "A Manufactory gives 2 coin a day plus 10% of its town's coin, and 20 coin when it is finished. It was 4 and 40.",
    "Upgrading a town shows its new upkeep before you pay."
  ]
};
