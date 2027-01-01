// A worn army says so. One regiment fought a whole war down to 10 of 100 while its badge read "1" and every card said
// "Win chance 100%", with six fresh ones at home (six-player playtest 2027-01-01, pt-warlord). The badge's ring shows the
// strength left, red once it is low (client-muster-flag-badge.ts), the March card counts the fresh ones, and one toast
// says it as it happens.
import { REGIMENT_SIZE, flagRegimentsTotal, regimentHomeAt, type FlagRegiment } from "@border-empires/shared";
import type { ClientState } from "../client-state/client-state.js";
import { waitingRegimentsFor } from "./client-regiments-flag-actions.js";
import { flagsFillFromRegimentsOnly } from "./client-regiments-flag-note.js";

/** An army with less than this share of its full strength is worn down. */
export const WORN_BELOW = 0.4;
/** Healed past this share, it can wear down anew. */
const RECOVERED_ABOVE = 0.7;

/** What share of its full strength the army on a flag has left; 1 for none. */
export const armyStrengthShare = (regiments: readonly FlagRegiment[] | undefined): number =>
  regiments?.length ? Math.min(1, flagRegimentsTotal(regiments) / (regiments.length * REGIMENT_SIZE)) : 1;

/** Whole regiments standing ready in towns and AFCs; forts keep theirs. */
export const freshAtHome = (state: Pick<ClientState, "me" | "tiles">, flag: { x: number; y: number }): number =>
  waitingRegimentsFor(flag).filter((r) => r.size >= REGIMENT_SIZE && regimentHomeAt(state.tiles.get(`${r.homeX},${r.homeY}`), state.me)?.kind !== "fort").length;

/** "Worn: 10 of 100 strong" and who could go instead. */
export const wornWithFresh = (worn: string, fresh: number): string => (worn && fresh > 0 ? `${worn} · ${fresh} fresh at home` : worn);

type OwnFlag = { x: number; y: number; regiments?: readonly FlagRegiment[] | undefined };
export type WornToast = { title: string; detail: string; focus: { x: number; y: number } };

/** One toast as an army wears down. It goes by the regiments, not the tile: the flag moves with a march. */
export const createWornArmyAnnouncer = (): ((state: Pick<ClientState, "me" | "tiles">, flags: readonly OwnFlag[], canShow: boolean) => WornToast | undefined) => {
  /** Regiments already spoken of; bounded by the ones still on a flag. */
  const told = new Set<string>();
  return (state, flags, canShow) => {
    if (!flagsFillFromRegimentsOnly()) return undefined;
    const standing = new Set<string>();
    for (const flag of flags) {
      const recovered = armyStrengthShare(flag.regiments) > RECOVERED_ABOVE;
      for (const regiment of flag.regiments ?? []) if (!recovered) standing.add(regiment.id);
    }
    for (const id of [...told]) if (!standing.has(id)) told.delete(id);
    if (!canShow) return undefined;
    const worn = flags.find((flag) => armyStrengthShare(flag.regiments) < WORN_BELOW && !flag.regiments!.some((r) => told.has(r.id)));
    if (!worn?.regiments) return undefined;
    for (const regiment of worn.regiments) told.add(regiment.id);
    const fresh = freshAtHome(state, worn);
    return {
      title: worn.regiments.length === 1 ? "Your regiment is worn down" : "Your army is worn down",
      detail: `${Math.round(flagRegimentsTotal(worn.regiments))} of ${worn.regiments.length * REGIMENT_SIZE} strong at (${worn.x}, ${worn.y}).${fresh > 0 ? ` ${fresh} fresh at home: tap the flag, Call Regiment.` : " Send it home to refill."}`,
      focus: { x: worn.x, y: worn.y }
    };
  };
};
