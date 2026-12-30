// How long a march takes to strike, for the Commit march sheet. It said "Flag fills in ~5m" and the town 13 tiles off
// fell after 10: the march still had to claim and fight its way there, and each fight on the way drew on the flag
// (fast playtest run 12, pt-warlord).
import { COMBAT_LOCK_MS, FRONTIER_CLAIM_MS, MUSTER_TRANSIT_MAX_TILES, MUSTER_TRANSIT_MS_PER_TILE } from "@border-empires/shared";
import { FILL_WHILE_ATTACKABLE, fillDurationText } from "../client-muster-fill-eta/client-muster-fill-eta.js";

/** The march's pace on open land, claim to claim, as played (25 steps, run 12): a claim is over sooner, but the next waits. */
const CLAIM_PACE_MS = 23_000;

/** `steps`: tiles from the flag to the target. `claims` / `fights`: how many of them it claims and fights for, the target included. */
export type MarchTravel = { steps: number; claims: number; fights: number };

/** Time to cross to the target: companies walk out from the flag for every step, so a far step takes longer. */
export const marchTravelMs = ({ steps, claims, fights }: MarchTravel): number => {
  const fought = Math.min(fights, steps);
  const claimed = Math.min(claims, steps - fought);
  let total = 0;
  for (let n = steps - fought - claimed + 1; n <= steps; n += 1) {
    const walk = Math.min(n, MUSTER_TRANSIT_MAX_TILES) * MUSTER_TRANSIT_MS_PER_TILE;
    total += n > steps - fought ? COMBAT_LOCK_MS + walk : Math.max(CLAIM_PACE_MS, FRONTIER_CLAIM_MS + walk);
  }
  return total;
};

/** "Strikes in ~12m, 13 tiles away". Fights on the way spend what filled, so the flag fills again; otherwise it fills as it walks. */
export const marchStrikeNote = (fillMs: number, travel: MarchTravel): string => {
  const crossing = marchTravelMs(travel);
  const total = travel.fights > 1 ? crossing + fillMs : Math.max(crossing, fillMs);
  return `Strikes in ~${fillDurationText(total)}, ${travel.steps} ${travel.steps === 1 ? "tile" : "tiles"} away · ${FILL_WHILE_ATTACKABLE}`;
};
