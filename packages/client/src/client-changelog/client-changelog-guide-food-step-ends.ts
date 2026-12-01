import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const GUIDE_FOOD_STEP_ENDS_ENTRY: Omit<ClientChangelogEntry, "createdAt"> = {
  introducedIn: "2026.11.29",
  title: "The guide's food steps no longer loop",
  why: "With no grain or fish nearby, the guide asked for Explore again after every flight that found none, and used up drone charges.",
  changes: [
    "The food steps ask for one drone flight at most, even if you close and reopen the game",
    "With no grain or fish in reach, they mark a free plot by your town for a Farm Plot first",
    "Marked plots are always inside your reach, where Build Farm Plot is offered",
    "With nothing left to try, the step ends: \"No food land yet: Farm Plots will feed your town\"",
    "The food steps no longer ask for a Relay Beacon"
  ]
};
