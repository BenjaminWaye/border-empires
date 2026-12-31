// Disband sends a flag's regiments home (docs/standing-regiments-plan.md: "Disband or Send home returns the
// regiments to their towns on foot, at strength"). Each walks back to the town or AFC it was raised at at
// REGIMENT_MARCH_MS_PER_TILE and waits there again, hurt or not; one whose home has fallen walks on to a
// town with room (regiments-runtime.ts tickPlayer). Only the flag's manpower that is not in a regiment goes back to the pool.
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
    ...(regiment.wins ? { wins: regiment.wins } : {}),
    ...(regiment.no ? { no: regiment.no } : {}),
    status: "MARCHING" as const,
    targetX: regiment.homeX,
    targetY: regiment.homeY,
    departedAt: now,
    arrivesAt: now + regimentMarchMs(flagX, flagY, regiment.homeX, regiment.homeY),
    returning: true as const,
    fromX: flagX,
    fromY: flagY,
    // The regiment tick sends the House its regiments, so it sees them marching home.
    pushPending: true as const
  }));
  player.regiments = [...(player.regiments ?? []), ...home];
  return flagRegimentsTotal(regiments);
};

/**
 * A flag is going away (Disband, gone stale, an AI flag with nothing to attack, off allied ground, its tile
 * abandoned or withdrawn from): its regiments walk home and the rest of its manpower goes back to the pool.
 */
export const returnFlagToHouse = (
  player: DomainPlayer,
  muster: { amount: number; regiments?: readonly FlagRegiment[] | undefined },
  flagX: number,
  flagY: number,
  now: number,
  credit: (player: DomainPlayer, amount: number) => void
): void => {
  const carriedHome = sendFlagRegimentsHome(player, muster.regiments, flagX, flagY, now);
  credit(player, Math.max(0, muster.amount - carriedHome));
};

/** True when the House's flag at (x, y) holds the named regiment. */
export const flagRegimentAt = (
  tiles: ReadonlyMap<string, { muster?: { ownerId: string; regiments?: readonly FlagRegiment[] | undefined } | undefined }>,
  playerId: string,
  at: { x: number; y: number; regimentId: string }
): boolean => {
  const muster = tiles.get(`${at.x},${at.y}`)?.muster;
  return muster?.ownerId === playerId && (muster.regiments?.some((r) => r.id === at.regimentId) ?? false);
};

/** Starts one of the flag's regiments home; returns the flag's new amount and regiments. */
export const takeRegimentOffFlag = (
  player: DomainPlayer,
  muster: { amount: number; regiments?: readonly FlagRegiment[] | undefined },
  regimentId: string,
  flagX: number,
  flagY: number,
  now: number
): { amount: number; regiments: FlagRegiment[] | undefined } => {
  const leaving = (muster.regiments ?? []).filter((r) => r.id === regimentId);
  const staying = (muster.regiments ?? []).filter((r) => r.id !== regimentId);
  const carried = sendFlagRegimentsHome(player, leaving, flagX, flagY, now);
  return { amount: Math.max(0, muster.amount - carried), regiments: staying.length ? staying : undefined };
};
