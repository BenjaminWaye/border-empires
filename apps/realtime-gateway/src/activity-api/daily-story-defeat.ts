// Wording for the day's heaviest defeat, shared by the standalone "Heaviest
// Defeat" headline and the version folded into the Open War line
// (daily-story.ts). Owner, 2026-12-14: gross tiles lost overstated it -- it
// counts frontier claimed and lost again inside the day, and frontier is free
// to take -- and if the realm didn't shrink it isn't a defeat at all. So the
// headline leads with the NET loss, goes untold when nobody shrank, and adds
// the gross loss and how much of it was garrisoned land as detail.
import type { ActivityApiResponse, TerritoryMomentumEntry } from "@border-empires/game-domain";

import { formatCount, MEANINGFUL_LOSS_SHARE, pluralize, territoryShrinkShare } from "./daily-story-text.js";

type Swing = NonNullable<ActivityApiResponse["biggestSwing24h"]>;
type Momentum = readonly Pick<TerritoryMomentumEntry, "playerId" | "net24h" | "tilesOwned">[];

/**
 * How many tiles smaller the loser's realm ended the day, or undefined when it
 * didn't shrink. An older sim sends no netTilesLost and picks the swing by
 * gross loss, so fall back to the momentum row and let it rule the story out.
 */
export const netTilesLostOf = (swing: Swing | null, momentum: Momentum): number | undefined => {
  if (!swing) return undefined;
  const net = swing.netTilesLost ?? -(momentum.find((entry) => entry.playerId === swing.playerId)?.net24h ?? 0);
  return net > 0 ? net : undefined;
};

/**
 * "a net 312 tiles (17% of their realm)" -- "a net" only when ground was won
 * back (otherwise it equals the gross loss), the share only when it is big
 * enough to be news.
 */
export const netLossPhrase = (swing: Swing, net: number, momentum: Momentum): string => {
  const share = territoryShrinkShare(swing.playerId, momentum);
  const percent = share !== undefined && share >= MEANINGFUL_LOSS_SHARE ? ` (${Math.round(share * 100)}% of their realm)` : "";
  return `${swing.tilesLost > net ? "a net " : ""}${pluralize(net, "tile")}${percent}`;
};

// Only reached when ground was won back, so lost >= 2.
const garrisonedPart = (garrisoned: number, lost: number): string => {
  if (garrisoned === 0) return "none of them garrisoned";
  if (garrisoned >= lost) return "every one of them garrisoned";
  return `${formatCount(garrisoned)} of them garrisoned`;
};

/**
 * " In all they lost 521 tiles, 48 of them garrisoned." Gross loss only when
 * ground was won back (otherwise it equals the net); garrisoned only when the
 * sim sends the count. Empty when there is nothing to add.
 */
export const lossDetailSentence = (swing: Swing, net: number): string => {
  const garrisoned = swing.garrisonedTilesLost;
  if (swing.tilesLost > net) {
    const tail = garrisoned === undefined ? "" : `, ${garrisonedPart(garrisoned, swing.tilesLost)}`;
    return ` In all they lost ${pluralize(swing.tilesLost, "tile")}${tail}.`;
  }
  if (garrisoned === undefined) return "";
  if (swing.tilesLost === 1) return garrisoned > 0 ? " It was garrisoned." : " It was not garrisoned.";
  if (garrisoned === 0) return " None of them were garrisoned.";
  if (garrisoned >= swing.tilesLost) return " Every one was garrisoned.";
  return ` ${formatCount(garrisoned)} of them were garrisoned.`;
};
