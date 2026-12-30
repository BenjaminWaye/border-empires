import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const RUN13_MESSAGES_ENTRY: ClientChangelogEntry = {
  createdAt: 1798637648000,
  introducedIn: "2026.12.30",
  title: "Messages that match what happens",
  why: "A few cards and alerts said something else than what the game then did.",
  changes: [
    "Queuing two builds at once no longer says \"Construction failed\" while both go up.",
    "The Town Captured card counts the FOOD slots Founding Concession saves on your first three towns.",
    "Scarcity Consignment's current delivery follows the deposits you garrison.",
    "A lost attack stays marked on the map as long as a win, and the \"I'm done\" summary counts attacks beaten back.",
    "A Manifest that reveals a resource says when there are no signs of it near your land.",
    "Standings lists every House, not only the top ten and your neighbours.",
    "\"Ends outside your reach\" closes when you tap another tile, instead of covering its menu.",
    "Destroying a rival's Relay Beacon gets the big gold marker, also at the end of a march.",
    "When your rank falls although your score did not, it says others grew faster.",
    "A Manifest for an Aether ability says so when you hold no Aether Tower to cast it from.",
    "The Fortify card says how much manpower a new fort goes on to spend garrisoning the land around it.",
    "A Trade Nexus that would add no coin to a town yet says so in the Build list.",
    "Full-screen cards wait until you have read a flight report, and the \"Zoomed out all the way\" hint no longer lies over other cards.",
    "A Manifest that brings the Ambaric Transformer along now shows the right price for the next one.",
    "Attack odds load while an expansion runs elsewhere, and \"From\" names the tile the attack leaves from.",
    "A town's name fades out of the way of a fight's result beside it, and an attack that could not be sent is marked on the map.",
    "Placing a Relay Beacon or a free AFC on a phone no longer covers the land you are placing it on.",
    "A Charter of Passage says how many tiles of its road are not garrisoned yet.",
    "Attacks and marches on an Insurgent camp say how much coin it pays.",
    "An attack whose flag is busy with other fights waits its turn and says \"Attack Waiting\", instead of failing after a minute of \"troops on the way\".",
    "On a phone, Show on map no longer puts its note on top of the place it shows.",
    "The 2D map notice shows once per device, and the Towns list says how many upgrades you can afford.",
    "The Under attack banner names a town you win back, wherever you are.",
    "Asking for a town back says when your own attack on it has to end first.",
    "Aether Bridge and the other tower abilities say when the tower itself lacks a Crystal slot.",
    "The guide's Expand To step moves on when a narrow coast has no free land left within your reach, and marks a free dock.",
    "The town screen says which land it will garrison automatically, and tapping \"City needs sedative biota\" says what biota is.",
    "Survey Sweep, Reveal Empire, Siphon and Aether Purge say they are cast from an Aether Tower, and a building short of a slot still shows its price.",
    "\"I'm done\" counts the Manifests you commissioned, and Cross the sea says how far from the tile you tapped it lands."
  ]
};
