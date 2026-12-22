import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const BUILDING_INVESTMENT_ENTRY: ClientChangelogEntry = {
  createdAt: 1797972170277,
  introducedIn: "2026.12.22",
  title: "Town buildings are bigger investments",
  why: "Town buildings were cheap and gave little, so filling a town felt like a chore. Cities also grew into Great Cities within days.",
  changes: [
    "Ancillary Factory: 600 manpower for +50 manpower per refill, and a town can hold as many as it has room for.",
    "Manufactory: 600 manpower for +8 coin/day and +40 coin when built. Ancillary Depot: 600 manpower for +600 manpower cap.",
    "Ministry Hall: 300 manpower, and it now reaches 20 tiles.",
    "Census Hall costs 600 manpower, halves its town's upgrade price and adds 40,000 population per connected Incubation Engine.",
    "Neural Works costs 600 manpower and now boosts every Ancillary Factory in its network, not one per town.",
    "Clearing House, Trade Nexus, Reserve Lattice, Farm Plots, Hydrogardens, refineries and their boosters, slot converters, Vivariums and Incubation Engines cost twice as much for the same effect.",
    "Towns with 100,000 people or more grow at half the previous speed."
  ]
};
