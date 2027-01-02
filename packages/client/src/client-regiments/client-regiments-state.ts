// The House's standing regiments, from the simulation's REGIMENTS push (shared
// regiments/regiments.ts; staging only). Held here, not on ClientState (at its
// 500-line budget): one module-level value, replaced whole by every push. No
// push has arrived on a server without the feature, so the town screen shows
// no Regiments card there.
import { parseRegimentsPayload, type NearestRival, type RegimentBattleReport, type RegimentState } from "@border-empires/shared";

export type ClientRegiments = {
  regiments: RegimentState[];
  /** The House's latest battles between regiments, newest first. */
  battles: RegimentBattleReport[];
  /** Out of Coin for them: they defend but don't attack. */
  unpaid?: true;
  nearestRival?: NearestRival;
  /** Server clock minus local clock when the push arrived, to count down ETAs. */
  clockOffsetMs: number;
};

let current: ClientRegiments | undefined;

/** Applies a REGIMENTS push; false when `msg` is not one (or is malformed). */
export const applyRegimentsMessage = (msg: Record<string, unknown>, localNowMs = Date.now()): boolean => {
  const payload = parseRegimentsPayload(msg);
  if (!payload) return false;
  current = payload.enabled ? { regiments: payload.regiments, battles: payload.battles ?? [], ...(payload.unpaid ? { unpaid: true as const } : {}), ...(payload.nearestRival ? { nearestRival: payload.nearestRival } : {}), clockOffsetMs: payload.serverNow - localNowMs } : undefined;
  return true;
};

export const clientRegiments = (): ClientRegiments | undefined => current;

/** True while your House can't pay its regiments, so none of its flags attack. */
export const regimentsAreUnpaid = (): boolean => current?.unpaid === true;

/** Test seam. */
export const resetClientRegiments = (): void => {
  current = undefined;
};
