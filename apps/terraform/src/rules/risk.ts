import { check } from "./engine.js";
import { onWatch } from "./rivalry.js";
import { RULES } from "./content.js";
import { scoreOf } from "./score.js";
import { standTarget } from "./stands.js";
import type { Game, House } from "./types.js";

/** What the player has built that a rival could take over tonight, and which rival. */
export const atRisk = (game: Game): readonly { readonly hex: number; readonly rival: House }[] =>
  game.phase !== "day" || (game.houses[0] && onWatch(game, game.houses[0], "land")) ? [] : game.hexes.flatMap((at, hex) => {
    if (at.owner !== 0 || !at.piece || at.piece.grown) return [];
    const rival = game.houses.find(({ id }) => id > 0 && check(game, id, { type: "buyout", hex }).ok);
    return rival ? [{ hex, rival }] : [];
  });

/** The points the player would lose if the worst takeover open tonight went through. */
export const takeoverLoss = (game: Game): number => {
  const me = game.houses[0];
  if (!me) return 0;
  const before = scoreOf(game, me).total;
  return Math.max(0, ...atRisk(game).map(({ hex, rival }) => {
    const at = game.hexes[hex];
    if (!at) return 0;
    at.owner = rival.id;
    const loss = before - scoreOf(game, me).total;
    at.owner = 0;
    return loss;
  }));
};

/** The points a last stand would take from the player tonight. Only ruthless rivals make one, only against the leader, and any watch stops it. */
export const standLoss = (game: Game): number => {
  const [me, ...rivals] = game.houses;
  if (!me || game.phase !== "day" || !game.kind.ruthless || onWatch(game, me)) return 0;
  return rivals.some(({ id, resources }) => resources.coins >= RULES.stand.coins && standTarget(game, id)?.id === 0) ? RULES.stand.points : 0;
};
