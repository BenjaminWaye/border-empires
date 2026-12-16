import type { SiegeBatteryVariant } from "@border-empires/shared";

/**
 * Cosmetic reaction to a battle the attacker's Siege Battery/Tower/Dread
 * Tower is close enough to bombard — see
 * client-battle-overlay/client-siege-bombardment.ts. Extracted out of
 * client-state.ts (already at the file-line cap) so new fields don't grow
 * that file.
 *
 * siegeAimOverrides is keyed by the battery's own tile key and holds at
 * most one target: a battery in range of two battles simply retargets to
 * whichever registered most recently, rather than trying to reserve one
 * battery per battle (see client-siege-bombardment.ts for the rationale).
 *
 * siegeBombardFxQueue entries carry the battle tile (x, y) plus, when known,
 * the firing structure's tile (fromX, fromY) and tier, so both renderers can
 * play the muzzle blast, shell arc and tier-specific impact
 * (client-fx-physics/siege-fire-recipes/).
 */
export type SiegeBombardFxCast = {
  x: number;
  y: number;
  queuedAt: number;
  fromX?: number;
  fromY?: number;
  tier?: SiegeBatteryVariant;
};

export const createInitialSiegeBombardmentState = () => ({
  siegeAimOverrides: new Map<string, { targetX: number; targetY: number; expiresAt: number }>(),
  siegeBombardFxQueue: [] as SiegeBombardFxCast[],
  // Target tile key -> the live attack a siege structure already fired for at
  // launch (client-siege-live-attacks.ts), so neither a later frame nor the
  // resolution broadcast fires it again. Pruned once forgetAt passes.
  siegeFiredAttacks: new Map<string, { id: string; attackerOwnerId: string; forgetAt: number }>()
});
