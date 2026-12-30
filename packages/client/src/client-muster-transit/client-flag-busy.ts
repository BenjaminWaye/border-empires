// A marching flag's strikes reserve part of its manpower on the server, and the flag's tile only says how many fights
// it has going (inFlightCount), not how much they hold. So the client counted 98 free, sent a direct attack, was
// refused, and sent it again three times while the tile said "troops on the way" (fast playtest run 14, pt-warlord).
// A refusal teaches it: that much is not free until one of the flag's fights ends.
//
// Bounded: one entry per own flag, dropped when a fight ends or after BUSY_MAX_MS. Never persisted.
import type { Tile } from "../client-types.js";

type BusyFlag = { x: number; y: number; muster?: Pick<NonNullable<Tile["muster"]>, "inFlightCount"> | undefined };

export const BUSY_MAX_MS = 60_000;
const busyByFlag = new Map<string, { needed: number; fights: number; at: number }>();

/** The server refused `needed` manpower from this flag. Says nothing when the flag has no fights of its own going. */
export const noteFlagBusy = (flag: BusyFlag, needed: number, nowMs = Date.now()): void => {
  const fights = flag.muster?.inFlightCount ?? 0;
  if (fights > 0 && needed > 0) busyByFlag.set(`${flag.x},${flag.y}`, { needed, fights, at: nowMs });
};

/** The most this flag can give right now, as far as the last refusal tells. */
export const busyFlagLimit = (flag: BusyFlag, nowMs = Date.now()): number => {
  const key = `${flag.x},${flag.y}`;
  const busy = busyByFlag.get(key);
  if (!busy) return Number.POSITIVE_INFINITY;
  if ((flag.muster?.inFlightCount ?? 0) >= busy.fights && nowMs - busy.at < BUSY_MAX_MS) return busy.needed - 1;
  busyByFlag.delete(key);
  return Number.POSITIVE_INFINITY;
};

/** Said in place of a fill time: the flag has the troops, its own fights hold them (review of PR 3437: "Flag fills in ~1m"). */
export const FLAG_BUSY_NOTE = "Flag waits for its own fight to end";
export const flagBusyFor = (flag: BusyFlag, needed: number): boolean => busyFlagLimit(flag) < needed;

export const resetBusyFlags = (): void => busyByFlag.clear();
