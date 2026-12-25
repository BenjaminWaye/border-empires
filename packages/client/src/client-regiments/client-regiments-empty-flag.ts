// A muster flag with no regiments (owner 2026-12-23: "a flag with no regiments attached needs a clear toast or
// warning so the player can see that"). With regiments on, a flag fills only from regiments
// (client-regiments-flag-note.ts), so an empty one never attacks, and "Holding 0 manpower" did not say so. Such a
// flag gets a warning line (the flag, the Flags list), a red map alert, and one toast when it runs out, again only
// after it has held regiments since. A flag with regiments on the way is not empty: it is waiting for them.
import { flagsFillFromRegimentsOnly } from "./client-regiments-flag-note.js";
import { onTheWayTo, trainingFor } from "./client-regiments-flag-actions.js";

type FlagLike = { x: number; y: number; amount: number };

export const EMPTY_FLAG_TITLE = "Flag has no regiments";

/** True for one of your flags that holds nothing and has nothing marching to it, while regiments are on. */
export const flagHasNoRegiments = (flag: FlagLike): boolean =>
  flagsFillFromRegimentsOnly() && Math.floor(flag.amount) <= 0 && onTheWayTo(flag).length === 0 && trainingFor(flag).length === 0;

/** The warning line, or "" when the flag is not empty. */
export const emptyFlagNote = (flag: FlagLike): string =>
  flagHasNoRegiments(flag) ? "No regiments: this flag can't attack. Call or train one." : "";

export type EmptyFlagToast = { title: string; detail: string; focus: { x: number; y: number } };

/**
 * Announces each flag once as it becomes empty. `flags` is every one of your flags; a flag that is gone, or holds
 * regiments again, is forgotten so it is announced again the next time it runs out.
 */
export const createEmptyFlagAnnouncer = (): ((flags: readonly FlagLike[], canShow: boolean) => EmptyFlagToast | undefined) => {
  const announced = new Set<string>();
  return (flags, canShow) => {
    const empty = flags.filter(flagHasNoRegiments);
    const emptyKeys = new Set(empty.map((flag) => `${flag.x},${flag.y}`));
    for (const key of [...announced]) if (!emptyKeys.has(key)) announced.delete(key);
    if (!canShow) return undefined;
    const fresh = empty.find((flag) => !announced.has(`${flag.x},${flag.y}`));
    if (!fresh) return undefined;
    announced.add(`${fresh.x},${fresh.y}`);
    return { title: EMPTY_FLAG_TITLE, detail: `The flag at (${fresh.x}, ${fresh.y}) can't attack. Call or train a regiment.`, focus: { x: fresh.x, y: fresh.y } };
  };
};
