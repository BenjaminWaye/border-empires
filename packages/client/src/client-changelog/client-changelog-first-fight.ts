import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const FIRST_FIGHT_ENTRY: ClientChangelogEntry = {
  introducedIn: "2026.12.29",
  title: "A first fight you can afford",
  why: "Land costs more the farther it is from home, and the first Insurgent camp was placed before that rule.",
  changes: [
    "From the next Sector Contest, each starting site has its Insurgent camp about 13 tiles out instead of 20, so marching there costs less than half as much.",
    "The manpower panel and the Chronicle agree on when your manpower is full.",
    "The guide card moves off a spot you just asked to be shown.",
    "The guide no longer asks you to expand past your reach, or to tap the camp while your drone is still out.",
    "A Manifest's card says what its buildings cost to run."
  ],
  createdAt: 1798537299763
};
