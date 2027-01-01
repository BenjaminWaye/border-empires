import { centreOf } from "../view/layout.js";
import type { Game } from "../rules/types.js";
/** Where each life project shows on the map, and what to say when it arrives. */
export const LIFE: Readonly<Record<string, { readonly where: "sea" | "wood" | "meadow"; readonly now: string; readonly later: string }>> = {
  "great-fish": { where: "sea", now: "Great fish leap in your nearest sea", later: "The fish wait for a sea" },
  songbirds: { where: "wood", now: "Songbirds settle in your forests", later: "The birds will come when you plant a forest" },
  "old-growth": { where: "wood", now: "Wildflowers carpet your old forests", later: "Wildflowers will carpet the forests you plant" },
  herds: { where: "meadow", now: "Herds graze your open land", later: "Herds will come to your open land" },
  "warm-currents": { where: "sea", now: "Warm water reaches your nearest sea", later: "The currents wait for a sea" },
  orchards: { where: "meadow", now: "Orchards blossom across your open land", later: "Orchards will blossom on your open land" },
  "great-migration": { where: "meadow", now: "Great herds cross your open land", later: "The herds will come to your open land" },
  pollinators: { where: "meadow", now: "Flowers open across your open land", later: "Flowers will open on your open land" }
};

/** Where this kind of life would settle, nearest the player's lander. */
export const settlesAt = (game: Game, where: "sea" | "wood" | "meadow"): number | undefined => {
  const from = centreOf(game.grid, game.houses[0]?.afc ?? 0);
  const far = (hex: number): number => { const at = centreOf(game.grid, hex); return Math.hypot(at.x - from.x, at.z - from.z); };
  return game.hexes.map((_, i) => i).filter((i) => {
    const hex = game.hexes[i];
    if (where === "sea") return hex?.terrain === "ocean";
    return hex?.owner === 0 && (where === "wood" ? hex.piece?.kind === "forest" : hex.terrain === "land" && !hex.piece);
  }).sort((a, b) => far(a) - far(b))[0];
};
