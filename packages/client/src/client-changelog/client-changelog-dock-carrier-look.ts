import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const DOCK_CARRIER_LOOK_ENTRY: ClientChangelogEntry = {
  createdAt: 1797234042785,
  introducedIn: "2026.12.14",
  title: "Armoured troop carrier",
  why: "The landing craft that carries infantry onto a beach from a dock was a few plain boxes.",
  changes: [
    "3D map: the troop carrier is now a detailed armoured landing craft, with plated sponsons, a non-slip troop bay, a command tower with a lit visor, a twin cannon, a turning radar and a hazard-striped bow ramp. Its light strips are in the attacking empire's colour.",
    "Afloat it rides the swell, lifts its bow under power and leaves a thruster wake; once it beaches it sits still.",
    "2D map: the carrier is drawn to match, with a wake while it sails."
  ]
};
