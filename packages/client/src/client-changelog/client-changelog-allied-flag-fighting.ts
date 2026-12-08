import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const ALLIED_FLAG_FIGHTING_ENTRY: Omit<ClientChangelogEntry, "createdAt"> = {
  introducedIn: "2026.12.08",
  title: "Fight from your flag on an ally's land",
  why: "A flag on an ally's land could only attack through your own tiles, so it couldn't fight at the edge of their territory.",
  changes: [
    "Your flag on an ally's tile now launches attacks and claims from that tile, by hand or on Advance and March; your own land is still used first when it also touches the target",
    "Land you take next to that flag is supplied through it while the alliance holds, so it isn't cut off",
    "If the flag is sent home, captured or swept, land that relied on it is cut off at once. Ending the alliance sends both sides' flags home straight away"
  ]
};
