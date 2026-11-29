import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const F15_R3_SWEEP_ENTRY: Omit<ClientChangelogEntry, "createdAt"> = {
  introducedIn: "2026.11.29",
  title: "Guide steps finish, and clearer flags and charges",
  why: "New players found guide steps that never finished, a card covering what it pointed at, and a few screens that said the wrong thing.",
  changes: [
    "The food step finishes once a Relay Beacon stands, instead of asking for another",
    "Grow your town's Expand To step counts two short claims as well as one long one",
    "The guide opens on your first look at the map, even while the drone is out",
    "With no open plot by your town, the Manufactory step marks land to take first",
    "Show me moves the map so the marked tile sits clear of the guide",
    "A refused Expand To gives its manpower back on the gauge",
    "Your first tap on a sealed charge starts your own pick of 2",
    "The charges button reads held, as in 0/2 held",
    "A marching flag shows the manpower its strike fires at, and Save commitment says what is saved",
    "Integrity's Show goes back to the map from Diplomacy",
    "A waystation's Activate card stays clear of the tracker",
    "Colour swatches are all different colours",
    "Town names no longer stutter, as in Kettleettlerun",
    "On phones, screens and panels are solid instead of see-through"
  ]
};
