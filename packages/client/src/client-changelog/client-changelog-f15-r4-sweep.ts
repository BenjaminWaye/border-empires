import type { ClientChangelogEntry } from "./client-changelog-data.js";

// First-15 playtest round 4 sweep: fight results, the guide card, diplomacy wording and the march cost.
export const F15_R4_SWEEP_ENTRY: Omit<ClientChangelogEntry, "createdAt"> = {
  introducedIn: "2026.11.29",
  title: "Fight results on the map, a guide that stays put",
  why: "Playtesters confirmed attacks and heard nothing back, lost the guide card to every popup, and met \"First Contact\" on Insurgent land.",
  changes: [
    "Confirm attack closes the battle screen on the target; \"Victory\" or \"Beaten back\" then shows on the tile",
    "The guide card stays open while the scout drone plans, flies and reports, and after alerts, until you fold it",
    "First Contact only fires for a rival House; Insurgent land gets its own tip",
    "A full Sector Contest's card leads with waiting for the next contest",
    "Diplomacy no longer marks which Houses are players, and labels a House's mood and its nature",
    "House messages show when an offer was accepted or declined, and messaging a House counts as meeting it",
    "The March sheet totals the tiles it will claim on the way and says when the flag fills past your commitment",
    "The AFC's scout drone refill clock counts down, and Iron Wall says what its bar counts",
    "Zooming out all the way offers the whole world map"
  ]
};
