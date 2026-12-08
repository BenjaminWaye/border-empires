import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const ALLIED_FLAG_FIGHTING_ENTRY: Omit<ClientChangelogEntry, "createdAt"> = {
  introducedIn: "2026.12.08",
  title: "Fight from your flag on an ally's land",
  why: "A flag on an ally's land could only attack through your own tiles, so it couldn't fight at the edge of their territory.",
  changes: [
    "Your flag on an ally's tile now launches attacks and claims from that tile onto the tiles it touches, by hand or on Advance and March (never across the sea from an ally's dock). Losing such an attack costs only the troops you sent",
    "Land you take next to that flag is supplied through it while the alliance holds, so it isn't cut off",
    "If the flag is sent home or swept, land that relied on it is cut off at once; if an enemy captures its tile, they take that land too. Ending the alliance sends both sides' flags home straight away",
    "The flag must still connect to your settled land or a dock; land it supplies doesn't count"
  ]
};
