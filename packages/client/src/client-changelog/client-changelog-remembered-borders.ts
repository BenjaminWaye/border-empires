import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const REMEMBERED_BORDERS_ENTRY: ClientChangelogEntry = {
  createdAt: 1798655724937,
  introducedIn: "2026.12.30",
  title: "See your neighbours' borders",
  why: "Another House's land faded to a faint tint as soon as your drone left, so it was hard to tell whose land was whose.",
  changes: [
    "Explored land another House garrisons keeps a clear border in its colour, also while out of sight. It shows the border as you last saw it.",
    "The map overview shows that land too, and the sealed charges no longer cover it.",
    "A marching flag no longer says it is stalled or fighting between two steps. An idle Take towns flag says no enemy town is in range.",
    "Tapping \"City needs sedative biota\" now also offers the first step."
  ]
};
