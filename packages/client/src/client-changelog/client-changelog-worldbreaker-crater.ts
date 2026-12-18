import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const WORLDBREAKER_CRATER_ENTRY: ClientChangelogEntry = {
  createdAt: 1797545952327,
  introducedIn: "2026.12.17",
  title: "The Worldbreaker Shot now tears a crater in the world",
  why: "The Sovereign Siege Engine's shot cost 1,000 coin and could fire every 10 minutes, which made the game's biggest weapon feel like a routine tax on one tile.",
  changes: [
    "The Worldbreaker Shot is now free, but fires only once every 24 hours",
    "Each shot blasts a huge 3x3 crater: every town in it loses 5 million people and is destroyed if that empties it, and every building in it is destroyed. Your own and allied land is spared",
    "This is the only way to destroy a town",
    "The engine charges first, then fires a beam into the sky before the shell falls on the target, and the whole world shakes for every player, on both the 2D and 3D maps",
    "The crater stays on the map for 24 hours"
  ]
};
