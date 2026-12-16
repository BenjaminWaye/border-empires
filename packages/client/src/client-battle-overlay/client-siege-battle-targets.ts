import { chebyshevWithWrap, siegeRangeRadius } from "@border-empires/shared";
import type { ClientState } from "../client-state/client-state.js";
import { siegeStructureBoostsAttacker } from "../client-fortification-overlays/client-fortification-overlays.js";
import { liveSiegeAttacks, type LiveSiegeAttackState } from "./client-siege-live-attacks.js";

// Client-visual only: decides which battles the siege FX may play on. Every
// siege effect (the Siege Battery bombardment, the Siege/Dread Tower beam and
// its kill shot) follows the sim's own attackerOutpostMult
// rule (apps/simulation/src/runtime-combat-support.ts), so none of them plays
// for a battle that no siege structure is actually boosting.

export type SiegeBattleTarget = { readonly x: number; readonly y: number };

/** The battle the Siege/Dread Tower on world tile (towerX, towerY) beams:
 * an attack its owner has in flight within siege range (the latest to
 * resolve), else the most recently started resolved battle there. Live
 * attacks count from launch, so the tower turns and beams for the whole
 * countdown rather than only once the result lands. Undefined when the tower
 * isn't active, its tile has changed hands, or its owner has no fight in
 * range — the tower then idles instead of beaming some unrelated fight
 * elsewhere on the map. */
export const siegeTowerBattleTargetFor = (
  state: Pick<ClientState, "tiles" | "activeBattles"> & Partial<LiveSiegeAttackState> & Partial<Pick<ClientState, "dormantStructures">>,
  keyFor: (x: number, y: number) => string,
  towerX: number,
  towerY: number,
  nowEpochMs: number = Date.now()
): SiegeBattleTarget | undefined => {
  const tower = state.tiles.get(keyFor(towerX, towerY));
  const ownerId = tower?.siegeBattery?.ownerId;
  if (!ownerId || !siegeStructureBoostsAttacker(tower, ownerId, state.dormantStructures)) return undefined;
  const range = siegeRangeRadius(tower?.siegeBattery?.variant);
  let live: { x: number; y: number; resolvesAt: number } | undefined;
  for (const attack of liveSiegeAttacks(state, keyFor, nowEpochMs)) {
    if (attack.attackerOwnerId !== ownerId || chebyshevWithWrap(towerX, towerY, attack.targetX, attack.targetY) > range) continue;
    if (!live || attack.resolvesAt > live.resolvesAt) live = { x: attack.targetX, y: attack.targetY, resolvesAt: attack.resolvesAt };
  }
  if (live) return { x: live.x, y: live.y };
  let latest: { x: number; y: number; startAt: number } | undefined;
  for (const battle of state.activeBattles.values()) {
    if (battle.attackerOwnerId !== ownerId || chebyshevWithWrap(towerX, towerY, battle.targetX, battle.targetY) > range) continue;
    if (!latest || battle.startAt > latest.startAt) latest = { x: battle.targetX, y: battle.targetY, startAt: battle.startAt };
  }
  return latest ? { x: latest.x, y: latest.y } : undefined;
};
