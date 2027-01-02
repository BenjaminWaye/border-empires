// How many regiments the end of a player's march takes, known from the moment it is ordered. A flag reports what it
// needs only beside its target, so ready regiments stayed at home for the whole walk: the march sheet said "calls 1
// regiment" and the flag then said "Keeps 1" with two of them waiting at the AFC (six-player playtest 2026-12-30,
// Jay). regiment-flag-supply.ts calls the ready ones at once and trains the rest while the army walks, as far as the
// pool covers the land on the way too.
//
// It is the whole number its effort takes there, the one the March card counted out. By the
// low end of the rough size the card said "calls 4, trains 4", four came, and the flag stood a tile from the town on
// "Needs 4-8 regiments, 4 here" and trained the rest one after another (six-player playtest 2027-01-02, pt-warlord and
// pt-predator). Out of sight too: the card counts the real defenders (gateway attack-preview-regiment-battle.ts), so the
// low end hid nothing. A drone's view lapsed between the card and the order, and of "calls 3, trains 1" two set off while
// the tracker promised an attack in 30 seconds (six-player playtest 2027-01-05, pt-predator).
import type { DomainPlayer, DomainTileState } from "@border-empires/game-domain";
import { requiredMusterForTarget } from "../runtime-combat-resolution.js";
import { emptyMarchWait, marchTileEffort, marchTileNeed } from "../runtime-muster-tick/muster-regiment-sizing.js";
import { simulationTileKey } from "../seed-state/seed-state.js";

type MarchCallState = { readonly players: Map<string, DomainPlayer>; readonly tiles: Map<string, DomainTileState> };

/**
 * Regiments the tile a march waits at takes, or else its target; 0 when the flag isn't on a march or needs none there.
 * `ready`: what the flag calls of the ones standing ready. On a House's open land one regiment is enough, but the effort
 * brings as many as it says: Normal and Double both called 1, and a player fought a war with one regiment, down to 10
 * strength, while six stood at home (six-player playtest 2027-01-01, pt-warlord). None is trained for it.
 */
export const marchTargetRegiments = (state: () => MarchCallState) => (playerId: string, flag: DomainTileState, ready = false): number => {
  const { players, tiles } = state();
  const muster = flag.muster;
  if (muster?.mode !== "MARCH" || muster.targetX === undefined || muster.targetY === undefined) return 0;
  const key = muster.regimentWait ? simulationTileKey(muster.regimentWait.x, muster.regimentWait.y) : simulationTileKey(muster.targetX, muster.targetY);
  const target = tiles.get(key);
  if (!target || target.ownerId === playerId) return 0;
  const input = {
    players, tiles, regimentsOnly: true,
    requiredMusterForTarget: (tile: DomainTileState, attackerId?: string) => requiredMusterForTarget(tile, attackerId ? players.get(attackerId) : undefined, tile.ownerId ? players.get(tile.ownerId) : undefined)
  };
  // Open land at the end is claimed from the pool, so none is trained for it. The ready ones go along, as many as the
  // effort says: "March that way" raised a flag at home and left all three standing (six-player playtest round 18, pt-warlord).
  if (!target.ownerId) return ready && target.terrain === "LAND" ? marchTileEffort(input, flag, playerId) : 0;
  const low = emptyMarchWait(input, flag, playerId, target)?.regiments ?? 0;
  if (low <= 0) return low;
  return Math.max(low, marchTileNeed(input, flag, playerId, target), ready ? marchTileEffort(input, flag, playerId) : 0);
};
