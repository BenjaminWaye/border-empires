import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const AFC_OVER_OWN_FORTS_ENTRY: ClientChangelogEntry = {
  createdAt: 1797670949098,
  introducedIn: "2026.12.19",
  title: "AFC landings clear their own ground",
  why: "A Palisade, Relay Beacon or any other building on or next to the tile you picked stopped Build AFC, and the button just didn't show up.",
  changes: [
    "Build AFC and replacement AFCs now blow up every building in their 3×3 landing zone, yours and hostile Houses' alike. Your own Palisade or Fort on the AFC's own tile stays.",
    "Hostile land in the landing zone becomes yours, so a new AFC can take out a rival's Relay Beacon on your border.",
    "Towns, docks, resources, Great Projects, relics, other AFCs, any ally's or truce partner's land, and ground under a rival's Aegis Lock still block the landing. Build AFC now shows which one instead of disappearing.",
    "Before you confirm, the button and the placement bar list what the landing destroys and whose land it takes, and the map tints each building it will destroy red."
  ]
};
