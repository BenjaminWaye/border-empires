import type { ActiveBattleOverlay } from "./client-battle-overlay.js";
import type { ClientState } from "../client-state/client-state.js";
import { nearestSiegeBatteryTileForBattle, type FortificationOverlayDeps } from "../client-fortification-overlays/client-fortification-overlays.js";

// How long a battery's cosmetic aim override sticks before it falls back to
// its normal nearest-rival-tile idle facing (client-fortification-overlays.ts).
// Long enough to cover the whole shot, the Dread Tower's charge and full beam
// included (client-fx-physics/siege-fire-recipes/, about 2.8 s), so the model
// never turns away mid-beam; short enough that a battery isn't stuck aiming at a
// long-finished battle. siege-fire-curves.test.ts checks every firing
// animation ends inside it.
export const SIEGE_AIM_DURATION_MS = 3000;

/**
 * Client-visual only: when a new battle starts (see
 * registerActiveBattleFromTileDelta in client-battle-overlay.ts), finds the
 * attacker's nearest in-range Siege Battery/Tower/Dread Tower and makes it
 * turn to aim at the battle tile and fire a purple ("Umbrite") bombardment
 * effect there. Only the attacker's own structures react -- siege is
 * offense-only for this feature. No-ops silently when no attacker-owned
 * siege structure is in range; never affects combat resolution. Returns
 * whether a structure fired.
 *
 * Call once per newly-registered battle (i.e. only when
 * `!state.activeBattles.has(key)` was true immediately before this battle's
 * registerActiveBattleFromTileDelta call). Deliberately does not attempt to
 * reserve a battery for a single battle: a siege structure already boosts
 * every ongoing battle in its range at once (attackerOutpostMult in
 * frontier-combat.ts), so when a battery is in range of two battles that
 * start close together it simply retargets to the most recent one --
 * last write wins on state.siegeAimOverrides.
 */
export const triggerSiegeBombardmentForNewBattle = (
  state: Pick<ClientState, "siegeAimOverrides" | "siegeBombardFxQueue">,
  fortDeps: FortificationOverlayDeps,
  battle: Pick<ActiveBattleOverlay, "attackerOwnerId" | "targetX" | "targetY">,
  nowMs: number
): boolean => {
  // Prune expired overrides here rather than adding a separate per-frame
  // pass: this map only ever grows on a new battle, so reclaiming space at
  // that same moment keeps it bounded by the count of siege structures that
  // have fired recently, never by total battles fought this session.
  for (const [key, override] of state.siegeAimOverrides) {
    if (override.expiresAt <= nowMs) state.siegeAimOverrides.delete(key);
  }
  const battery = nearestSiegeBatteryTileForBattle(fortDeps, battle.targetX, battle.targetY, battle.attackerOwnerId);
  if (!battery) return false;
  state.siegeAimOverrides.set(fortDeps.keyFor(battery.x, battery.y), {
    targetX: battle.targetX,
    targetY: battle.targetY,
    expiresAt: nowMs + SIEGE_AIM_DURATION_MS
  });
  // The firing structure's tile and tier let the renderers stage the shot from
  // the structure itself (muzzle blast, shell arc) and escalate by tier.
  const tier = fortDeps.tiles.get(fortDeps.keyFor(battery.x, battery.y))?.siegeBattery?.variant ?? "SIEGE_BATTERY";
  state.siegeBombardFxQueue.push({ x: battle.targetX, y: battle.targetY, queuedAt: Date.now(), fromX: battery.x, fromY: battery.y, tier });
  return true;
};
