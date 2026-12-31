import type { DomainTileState } from "@border-empires/game-domain";

import type { PersonalImpactEvent } from "../personal-impact-log/personal-impact-log.js";

/**
 * What a new reach anchor (a Relay Beacon, an AFC, a town) brought in, for the player's timeline: land and towns
 * claimed this way never go through a claim order, so the Chronicle and "This visit" left them out (fast playtest
 * run 4, pt-warlord: four towns, "2 towns taken").
 *
 * One entry per activation, not per tile: a landing covers hundreds of tiles, and as tile flips a busy launch day of
 * them would push real battles out of the capped flip log.
 */
export const reachClaimImpacts = (
  tiles: ReadonlyMap<string, DomainTileState>,
  claimedTileKeys: readonly string[],
  playerId: string,
  claimCommandId: string,
  occurredAt: number
): PersonalImpactEvent[] => {
  const claimed = claimedTileKeys.flatMap((key) => tiles.get(key) ?? []);
  const last = claimed.at(-1);
  if (!last) return [];
  const impacts: PersonalImpactEvent[] = [
    { id: `land-claimed:${claimCommandId}:${last.x}:${last.y}`, kind: "LAND_CLAIMED", playerId, occurredAt, x: last.x, y: last.y, tileCount: claimed.length }
  ];
  for (const { x, y, town } of claimed) {
    if (!town) continue;
    const population = town.population ?? 0;
    impacts.push({
      id: `town-captured:${claimCommandId}:${x}:${y}`,
      kind: "TOWN_CAPTURED",
      playerId,
      occurredAt,
      x,
      y,
      ...(town.name ? { townName: town.name } : {}),
      townTier: town.populationTier,
      townSurvived: true,
      populationBefore: population,
      populationAfter: population,
      capturedStructureTypes: []
    });
  }
  return impacts;
};
