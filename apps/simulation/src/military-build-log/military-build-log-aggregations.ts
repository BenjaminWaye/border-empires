// Pure aggregation over MilitaryBuild[] (military-build-log.ts), mirroring
// combat-manpower-log-aggregations.ts.
import type { TopMilitaryBuilder24h } from "@border-empires/game-domain";

import type { MilitaryBuild } from "./military-build-log.js";

/**
 * The player who finished the most military works in the trailing 24h, with
 * the fortification/siege split for the headline copy. On a tie the player
 * with the oldest build still in the window wins (first inserted into the
 * map), which keeps the result deterministic for a given log.
 * `excludePlayerId` should be the barbarian system player id.
 */
export const computeTopMilitaryBuilder24h = (log: readonly MilitaryBuild[], excludePlayerId: string): TopMilitaryBuilder24h => {
  const byPlayer = new Map<string, { fortifications: number; siegeWorks: number }>();
  for (const build of log) {
    if (build.playerId === excludePlayerId) continue;
    const counts = byPlayer.get(build.playerId) ?? { fortifications: 0, siegeWorks: 0 };
    if (build.kind === "FORTIFICATION") counts.fortifications += 1;
    else counts.siegeWorks += 1;
    byPlayer.set(build.playerId, counts);
  }
  let best: NonNullable<TopMilitaryBuilder24h> | null = null;
  for (const [builderId, counts] of byPlayer) {
    const built = counts.fortifications + counts.siegeWorks;
    if (!best || built > best.built) best = { builderId, built, ...counts };
  }
  return best;
};
