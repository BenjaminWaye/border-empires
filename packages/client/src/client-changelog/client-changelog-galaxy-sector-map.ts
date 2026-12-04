import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const GALAXY_SECTOR_MAP_ENTRY: Omit<ClientChangelogEntry, "createdAt"> = {
  introducedIn: "2026.12.04",
  title: "The Sector Map shows every open sector",
  why: "The Sector Map listed only your own sectors, so there was no way to find an open sector to join.",
  changes: [
    "Open sectors appear on the Sector Map, grouped into clusters that split as you zoom in",
    "Zoom with + and −, the mouse wheel or a tap on a cluster; drag to pan; Fit shows the whole galaxy",
    "Land here on an open sector's card takes you straight there, guests included",
    "Arrow keys move between sectors; a cluster says how many of its sectors have room",
    "The wheel zooms where you point, in proportion to how far it turns",
    "If an open sector can't be entered, its card says \"Couldn't enter that sector. Try again.\" and you stay on the map",
    "Without the map, the sector list names a few open sectors and counts the rest (\"N more open sectors\")"
  ]
};
