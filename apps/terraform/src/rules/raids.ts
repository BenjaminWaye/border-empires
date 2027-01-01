import { isWonder } from "./content.js";
import { greatGround } from "./places.js";
import { houseAt } from "./reach.js";
import { scoreOf } from "./score.js";
import type { Game, Hex, Piece } from "./types.js";

/** What a raid leaves of a piece: grown things fall back a step, and a young forest burns to the ground. Wonders and plain cities and buildings stand. */
export const afterRaid = (piece: Piece): Piece | undefined => (piece.grown ? { ...piece, grown: false } : undefined);
export const canBeRaided = (at: Hex | undefined): boolean => at?.piece !== undefined && !isWonder(at.piece.project ?? "") && (at.piece.grown === true || at.piece.kind === "forest");

/** The points its House would lose if this hex were raided now, with every town, wood and place it is part of. */
export const raidLoss = (game: Game, hex: number): number => {
  const at = game.hexes[hex];
  if (!at?.piece || !canBeRaided(at)) return 0;
  const [house, piece] = [houseAt(game, at.owner), at.piece];
  const before = scoreOf(game, house).total;
  at.piece = afterRaid(piece);
  const loss = before - scoreOf(game, house).total;
  at.piece = piece;
  return loss;
};

/** Where a raid on this House would hurt most, worst first. */
export const softSpots = (game: Game, id: number): readonly { readonly hex: number; readonly points: number }[] => {
  let safe: ReadonlySet<number> | undefined;
  return game.hexes.flatMap((at, hex) => (at.owner === id && canBeRaided(at) && !(safe ??= greatGround(game, houseAt(game, id))).has(hex) ? [{ hex, points: raidLoss(game, hex) }] : [])).filter(({ points }) => points > 1).sort((a, b) => b.points - a.points);
};
