// A march that ended while a strike's result was still on its way. Results come on the control socket and tile
// updates on the bulk one, with no order between them, so the update that ends a march can overtake its last
// strike's result: the summary then missed that strike's tile, manpower and any town. Its end is held until the
// results it waits for are in, or HOLD_MS passed.
import type { MarchTally } from "./client-march-tally.js";

/** Longer than DUE_SOON_MS (client-march-strike-flags.ts), so a strike about to land still has time to report. */
export const MARCH_END_HOLD_MS = 3_000;

export type HeldMarchEnd = {
  flagKey: string;
  tally: MarchTally;
  waitingFor: Set<string>;
  /** Announces the march; runs once. */
  finish: () => void;
  /** Drops the march unannounced. */
  cancel: () => void;
};
const heldByState = new WeakMap<object, Set<HeldMarchEnd>>();

/** Holds a march's end until `settleHeldStrike` has seen every strike it waits for, or the hold runs out. */
export const holdMarchEnd = (state: object, end: Omit<HeldMarchEnd, "waitingFor" | "cancel">, commandIds: readonly string[]): void => {
  let held = heldByState.get(state);
  if (!held) heldByState.set(state, (held = new Set()));
  const ends = held;
  const entry: HeldMarchEnd = {
    ...end,
    waitingFor: new Set(commandIds),
    finish: () => {
      if (!ends.has(entry)) return;
      entry.cancel();
      end.finish();
    },
    cancel: () => {
      ends.delete(entry);
      clearTimeout(timer);
    }
  };
  ends.add(entry);
  const timer = setTimeout(entry.finish, MARCH_END_HOLD_MS);
};

/** The held march waiting for this strike. */
export const heldMarchEndFor = (state: object, commandId: string): HeldMarchEnd | undefined =>
  [...(heldByState.get(state) ?? [])].find((end) => end.waitingFor.has(commandId));

/** This strike is counted; the march is announced once it was the last one. */
export const settleHeldStrike = (end: HeldMarchEnd, commandId: string): void => {
  end.waitingFor.delete(commandId);
  if (end.waitingFor.size === 0) end.finish();
};

/** A new season's map must not get last season's march results. */
export const dropHeldMarchEnds = (state: object): void => {
  for (const end of [...(heldByState.get(state) ?? [])]) end.cancel();
};
