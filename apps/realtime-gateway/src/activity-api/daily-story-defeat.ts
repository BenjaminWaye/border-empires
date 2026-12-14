// Wording for the day's heaviest defeat, shared by the standalone "Heaviest
// Defeat" headline and the version folded into the Open War line
// (daily-story.ts). Gross tiles lost alone overstated it (owner, 2026-12-14):
// it counts frontier claimed and lost again inside the day, and frontier is
// free to take. So the copy also says how much of the loss was garrisoned
// land, and how much smaller the realm ended up after ground won back.
import type { ActivityApiResponse, TerritoryMomentumEntry } from "@border-empires/game-domain";

import { formatCount, MEANINGFUL_LOSS_SHARE, pluralize, territoryShrinkShare } from "./daily-story-text.js";

type Swing = NonNullable<ActivityApiResponse["biggestSwing24h"]>;
type Momentum = readonly Pick<TerritoryMomentumEntry, "playerId" | "net24h" | "tilesOwned">[];

/** ", 48 of them garrisoned" -- empty when the sim sends no garrisoned count. */
export const garrisonedClause = (swing: Pick<Swing, "tilesLost" | "garrisonedTilesLost">): string => {
  const garrisoned = swing.garrisonedTilesLost;
  if (garrisoned === undefined) return "";
  if (garrisoned === 0) return ", none of them garrisoned";
  if (garrisoned >= swing.tilesLost) return swing.tilesLost === 1 ? ", a garrisoned one" : ", every one of them garrisoned";
  return `, ${formatCount(garrisoned)} of them garrisoned`;
};

/**
 * " All told, their realm is 312 tiles smaller (18%)." -- the net change
 * after ground won back. Empty when the loser has no momentum row.
 */
export const netLossSentence = (playerId: string, momentum: Momentum): string => {
  const entry = momentum.find((candidate) => candidate.playerId === playerId);
  if (!entry) return "";
  if (entry.net24h > 0) return ` All told, they still ended the day ${pluralize(entry.net24h, "tile")} up.`;
  if (entry.net24h === 0) return " All told, they ended the day no smaller.";
  const share = territoryShrinkShare(playerId, momentum);
  const percent = share !== undefined && share >= MEANINGFUL_LOSS_SHARE ? ` (${Math.round(share * 100)}%)` : "";
  return ` All told, their realm is ${pluralize(-entry.net24h, "tile")} smaller${percent}.`;
};
