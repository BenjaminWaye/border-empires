import type { ClientChangelogEntry } from "./client-changelog-data.js";

// No price or shop link here: the changelog is shown in the apps too (docs/gdd.md §8).
export const GILDED_CRESTS_ENTRY: ClientChangelogEntry = {
  createdAt: 1797406777967,
  introducedIn: "2026.12.16",
  title: "Gilded crests, and a clean crest on every flag",
  why: "The eight newest crests deserved to look like real treasure, and some crests showed a speckle of other crests' edges on their muster flags.",
  changes: [
    "Phoenix, Dragon, Dire wolf, Sun lion, Eclipse, Orrery, Storm cog and Ouroboros are now cast as raised gold relics, engraved with feathers, scales and fur, and set with a stone: a ruby, amber, sapphires, an obsidian moon, a lapis world, a storm-crystal bolt, an emerald eye. The light plays across the metal.",
    "Each one moves: the orrery's moons orbit, the storm cog turns and its crystal bolt flashes, the wolf's eyes burn, embers rise from the phoenix.",
    "On 3D muster flags they are stitched in gold thread, with a glint and a glowing aura in the colour of their stone. On the 2D pennant they are drawn in gold.",
    "Fixed: Airship, Compass, Phoenix and Eclipse showed a grainy speckle on 3D muster flags.",
    "With reduced motion turned on in your device settings, gilded crests stay still."
  ]
};
