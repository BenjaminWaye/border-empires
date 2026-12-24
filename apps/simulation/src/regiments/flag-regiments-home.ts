// Disband sends a flag's regiments home (docs/standing-regiments-plan.md: "Disband or Send home returns the
// regiments to their towns on foot, at strength"). Each walks back to the town or AFC it was raised at at
// REGIMENT_MARCH_MS_PER_TILE and waits there again, hurt or not; one whose home has fallen is lost on arrival
// (regiments-runtime.ts tickPlayer). Only the flag's manpower that is not in a regiment goes back to the pool.
import type { DomainPlayer } from "@border-empires/game-domain";
import { flagRegimentsTotal, regimentMarchMs, type FlagRegiment } from "@border-empires/shared";

/** Starts the flag's regiments home; returns the manpower they carry (none of it goes to the pool). */
export const sendFlagRegimentsHome = (player: DomainPlayer, regiments: readonly FlagRegiment[] | undefined, flagX: number, flagY: number, now: number): number => {
  if (!regiments?.length) return 0;
  const home = regiments.map((regiment) => ({
    id: regiment.id,
    homeX: regiment.homeX,
    homeY: regiment.homeY,
    size: regiment.size,
    status: "MARCHING" as const,
    targetX: regiment.homeX,
    targetY: regiment.homeY,
    departedAt: now,
    arrivesAt: now + regimentMarchMs(flagX, flagY, regiment.homeX, regiment.homeY),
    returning: true as const,
    // The regiment tick sends the House its regiments, so it sees them marching home.
    pushPending: true as const
  }));
  player.regiments = [...(player.regiments ?? []), ...home];
  return flagRegimentsTotal(regiments);
};
