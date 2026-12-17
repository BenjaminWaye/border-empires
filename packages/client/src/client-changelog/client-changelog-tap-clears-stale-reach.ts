import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const TAP_CLEARS_STALE_REACH_ENTRY: ClientChangelogEntry = {
  createdAt: 1797492769310,
  introducedIn: "2026.12.17",
  title: "Tapping your land clears a rival's dead reach",
  why: "Your own land could keep reading \"Inside <House> Reach\" days after that House's Relay Beacon was razed, and tapping the tile never corrected it.",
  changes: [
    "Opening a tile now takes its reach owner from the server, so a rival's reach that no longer covers it drops off the tile menu and the map hatch"
  ]
};
