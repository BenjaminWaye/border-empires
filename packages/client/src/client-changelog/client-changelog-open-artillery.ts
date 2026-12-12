import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const OPEN_ARTILLERY_ENTRY: ClientChangelogEntry = {
  createdAt: 1797088599979,
  introducedIn: "2026.12.12",
  title: "Open artillery buildings",
  why: "The battery and Siege Tower needed stronger, more distinct building silhouettes.",
  changes: [
    "The Siege Battery is now an exposed recoil-mounted gun between low armoured wings.",
    "The Siege Tower is a tall twin-pier installation carrying a large split-rail beam accelerator, with a forked muzzle and recessed energy channel.",
    "The decorative black inspection tray in front of the Umbrite Rig has been removed.",
    "The 2D map and menu art match the new models, including finished service fittings, vessel seams and platform details.",
    "Siege Batteries under construction or being removed now correctly hold their targeting heads still.",
    "Replacing siege models now releases their native GPU instance buffers."
  ]
};
