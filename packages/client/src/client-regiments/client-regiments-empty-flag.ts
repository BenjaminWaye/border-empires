// A muster flag with no regiments (owner 2026-12-23: "a flag with no regiments attached needs a clear toast or
// warning so the player can see that"). With regiments on, a flag fills only from regiments
// (client-regiments-flag-note.ts), so an empty one never attacks, and "Holding 0 manpower" did not say so. Such a
// flag gets a warning line (the flag, the Flags list), a red map alert, and one toast when it runs out, again only
// after it has held regiments since. A flag just raised has run out of nothing: it gets no toast. A flag with regiments on the way is not empty: it is waiting for them.
import { flagsFillFromRegimentsOnly } from "./client-regiments-flag-note.js";
import { onTheWayTo, refillingFor, trainingFor } from "./client-regiments-flag-actions.js";

type FlagLike = { x: number; y: number; amount: number };

export const EMPTY_FLAG_TITLE = "Flag has no regiments";

/** True for one of your flags that holds nothing and has nothing marching to it, while regiments are on. */
export const flagHasNoRegiments = (flag: FlagLike): boolean =>
  flagsFillFromRegimentsOnly() && Math.floor(flag.amount) <= 0 && onTheWayTo(flag).length === 0 && trainingFor(flag).length === 0 && refillingFor(flag).length === 0;

/** The warning line, or "" when the flag is not empty. */
export const emptyFlagNote = (flag: FlagLike): string =>
  flagHasNoRegiments(flag) ? "No regiments: this flag can't attack. Call or train one." : "";

/**
 * A flag must stand empty this long before the toast. A regiment's arrival comes as two updates, "no longer marching"
 * and "on the flag"; between them the toast said "no regiments" over a flag holding four (playtest 2026-12-30, pt-predator).
 */
export const EMPTY_FLAG_HOLD_MS = 4_000;

export type EmptyFlagToast = { title: string; detail: string; focus: { x: number; y: number } };

/**
 * Announces each flag once as it runs out of regiments. `flags` is every one of your flags; only one seen holding
 * regiments (or waiting for some on the way) can run out, so raising a flag no longer opens a warning over the menu
 * you need to fill it (playtest 2026-12-27).
 */
export const createEmptyFlagAnnouncer = (): ((flags: readonly FlagLike[], canShow: boolean, nowMs: number) => EmptyFlagToast | undefined) => {
  const manned = new Set<string>();
  /** Since when each flag that ran out has stood empty; only flags still standing are kept. */
  const emptySince = new Map<string, number>();
  return (flags, canShow, nowMs) => {
    const empty = flags.filter(flagHasNoRegiments);
    const keyOf = (flag: FlagLike): string => `${flag.x},${flag.y}`;
    const standing = new Set(flags.map(keyOf));
    for (const key of [...manned]) if (!standing.has(key)) manned.delete(key);
    for (const key of [...emptySince.keys()]) if (!standing.has(key)) emptySince.delete(key);
    for (const flag of flags) {
      const key = keyOf(flag);
      if (!empty.includes(flag)) {
        manned.add(key);
        emptySince.delete(key);
      } else if (!emptySince.has(key)) emptySince.set(key, nowMs);
    }
    if (!canShow) return undefined;
    const fresh = empty.find((flag) => manned.has(keyOf(flag)) && nowMs - (emptySince.get(keyOf(flag)) ?? nowMs) >= EMPTY_FLAG_HOLD_MS);
    if (!fresh) return undefined;
    manned.delete(keyOf(fresh));
    return { title: EMPTY_FLAG_TITLE, detail: `The flag at (${fresh.x}, ${fresh.y}) can't attack. Call or train a regiment.`, focus: { x: fresh.x, y: fresh.y } };
  };
};
