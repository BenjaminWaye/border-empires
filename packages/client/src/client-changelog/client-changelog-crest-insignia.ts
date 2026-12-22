import type { ClientChangelogEntry } from "./client-changelog-data.js";

// No price or shop link here: the changelog is shown in the apps too (docs/gdd.md §8).
export const CREST_INSIGNIA_ENTRY: ClientChangelogEntry = {
  createdAt: 1797975568756,
  introducedIn: "2026.12.22",
  title: "House crests redrawn as aether-age insignia",
  why: "The crests looked like old heraldry clip-art beside the rest of the game. They now read as the insignia of an age of starships and aether.",
  changes: [
    "Every crest is redrawn as one clean line on a cut-corner insignia in your House colour, wherever your emblem shows: the HUD, ranks, diplomacy, battles, your profile and the crest picker.",
    "The free crests have new names: Drive cog, Grav anchor, Relay spire, Beacon, Corvette, Crossed drivers, Thrust wing, Cipher key, Nav star, Void kraken, Stag and Forge hammer. You keep the crest you wear.",
    "The Dragon, Sun lion and Kraken are simpler, so they are easier to tell apart at small sizes.",
    "The Phoenix, Dragon, Dire wolf, Sun lion, Eclipse, Orrery, Storm cog and Ouroboros are now the Prism series: a slowly turning foil edge and a glowing device, and shimmering prism thread on your muster flags.",
    "Crests found in waystations are marked by a dashed aether keyline.",
    "On muster flags a crest is stitched as a patch with a dark outline, so it stays clear on every House colour, a yellow House included."
  ]
};
