import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const SIEGE_INSTALLATIONS_ENTRY: ClientChangelogEntry = {
  createdAt: 1797082691338,
  introducedIn: "2026.12.12",
  title: "Siege architecture renewed",
  why: "Siege structures used older models that did not match the newer buildings.",
  changes: [
    "Siege Batteries, Siege Towers and Dread Towers now use detailed armoured architecture, marble foundations and brass trim.",
    "Each siege tier has its own matching 2D map and menu artwork.",
    "The retained Umbrite Rig model now shares the refinery building style."
  ]
};
