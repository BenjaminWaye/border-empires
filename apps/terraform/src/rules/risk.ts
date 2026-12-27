import { check } from "./engine.js";
import { onWatch } from "./rivalry.js";
import type { Game, House } from "./types.js";

/** What the player has built that a rival could take over tonight, and which rival. */
export const atRisk = (game: Game): readonly { readonly hex: number; readonly rival: House }[] =>
  game.phase !== "day" || (game.houses[0] && onWatch(game, game.houses[0], "land")) ? [] : game.hexes.flatMap((at, hex) => {
    if (at.owner !== 0 || !at.piece || at.piece.grown) return [];
    const rival = game.houses.find(({ id }) => id > 0 && check(game, id, { type: "buyout", hex }).ok);
    return rival ? [{ hex, rival }] : [];
  });
