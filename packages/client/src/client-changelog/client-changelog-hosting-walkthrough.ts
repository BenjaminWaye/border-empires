import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const HOSTING_WALKTHROUGH_ENTRY: Omit<ClientChangelogEntry, "createdAt"> = {
  introducedIn: "2026.12.11",
  title: "One galaxy map, and hosting a sector without detours",
  why: "Hosting a sector took two different galaxy maps, lost the star you picked at checkout, and never said which sector you were in or that friends need their own subscription.",
  changes: [
    "Space View has one galaxy map: the Sector Map, with the Court at its centre and every Planet on it",
    "Host a sector opens the map to pick a star, and that star is kept while you subscribe",
    "The map no longer marks a spot to fund on its own; tap a grey star",
    "Hosting and invites say each player needs their own subscription, and when Enter appears",
    "An invite opened as a guest says joining needs an account and a subscription",
    "The landing card and the Victory race box name the sector you are in",
    "The galaxy map draws starlanes, territory, raids in flight, Probes, smoke and builds, as the Court map did",
    "Hosting costs USD 5 a month per player, down from USD 10"
  ]
};
