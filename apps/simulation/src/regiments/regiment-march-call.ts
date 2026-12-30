// How many regiments the end of a player's march takes, known from the moment it is ordered. A flag reports what it
// needs only beside its target, so ready regiments stayed at home for the whole walk: the march sheet said "calls 1
// regiment" and the flag then said "Keeps 1" with two of them waiting at the AFC (six-player playtest 2026-12-30,
// Jay). regiment-flag-supply.ts calls the ready ones at once. It trains the rest only beside the target, since the
// pool pays for the land on the way first.
import type { DomainPlayer, DomainTileState } from "@border-empires/game-domain";
import { requiredMusterForTarget } from "../runtime-combat-resolution.js";
import { emptyMarchWait } from "../runtime-muster-tick/muster-regiment-sizing.js";
import { simulationTileKey } from "../seed-state/seed-state.js";

type MarchCallState = { readonly players: Map<string, DomainPlayer>; readonly tiles: Map<string, DomainTileState> };

/** The low end of the rough number the player is shown, never the exact defence; 0 when the flag isn't on a march. */
export const marchTargetRegiments = (state: () => MarchCallState) => (playerId: string, flag: DomainTileState): number => {
  const { players, tiles } = state();
  const muster = flag.muster;
  if (muster?.mode !== "MARCH" || muster.targetX === undefined || muster.targetY === undefined) return 0;
  const target = tiles.get(simulationTileKey(muster.targetX, muster.targetY));
  // Open land at the end is claimed from the pool: no regiment is needed for it.
  if (!target?.ownerId || target.ownerId === playerId) return 0;
  const input = {
    players, tiles, regimentsOnly: true,
    requiredMusterForTarget: (tile: DomainTileState, attackerId?: string) => requiredMusterForTarget(tile, attackerId ? players.get(attackerId) : undefined, tile.ownerId ? players.get(tile.ownerId) : undefined)
  };
  return emptyMarchWait(input, flag, playerId, target)?.regiments ?? 0;
};
