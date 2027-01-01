// Owner, 2027-01-01, playing their own test world.
import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const BATTLE_FIRST_ENTRY: ClientChangelogEntry = {
  createdAt: 1798836312692,
  introducedIn: "2027.01.01",
  title: "Battles come first",
  why: "A battle's screen gave odds without a reason, and a tile under attack offered everything except news of the fight.",
  changes: [
    "The battle screen opens for every attack you start on a tile, not only from the tile's Attack button",
    "Low odds say why: \"You have no Umbrite Weapons Factory: their strength ×2\"",
    "Attacking land its new owner has just taken says when their troops leave, so you can wait and take it without a fight",
    "Land a rival has just taken shows a soldier and the seconds its troops stay",
    "The attack card is shorter: costs wait behind Details, and a new flag's choices fold into one line",
    "A tile with a fight on it shows the fight first; its other actions wait behind Other actions",
    "The yellow spikes and two-colour stripes on land inside another House's reach are gone from the map"
  ]
};
