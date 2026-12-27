// The regiments standing on one of your flags, each with its health (owner 2026-12-23: "I want to see the health of
// each regiment on the flag"). The server keeps them on the flag (MusterState.regiments, shared
// regiments/flag-regiments.ts); client-regiments-roster.ts draws them: an attack's losses come off the ones it sent, and Disband walks them home.
import { REGIMENT_SIZE, flagRegimentsTotal, type FlagRegiment } from "@border-empires/shared";

/** Disband's row while the flag has regiments: they walk home, only the rest returns to the pool. */
export const flagRegimentsDisband = (regiments: readonly FlagRegiment[] | undefined, amount: number): { cost: string; detail: string } | undefined => {
  if (!regiments?.length) return undefined;
  const count = regiments.length;
  const loose = Math.max(0, Math.floor(amount - flagRegimentsTotal(regiments)));
  return {
    cost: `${count} regiment${count === 1 ? "" : "s"} go home`,
    detail: `Remove the flag. Its ${count} regiment${count === 1 ? " walks" : "s walk"} home at the strength ${count === 1 ? "it has" : "they have"} left${loose > 0 ? `, and ${loose} manpower returns to your pool` : ""}.`
  };
};

/** The flag's weakest regiment: the one Send Home sends (ties go to the last one called). */
export const weakestFlagRegiment = (regiments: readonly FlagRegiment[] | undefined): FlagRegiment | undefined =>
  regiments?.reduce<FlagRegiment | undefined>((weakest, regiment) => (!weakest || regiment.size <= weakest.size ? regiment : weakest), undefined);

/**
 * The Send Home row for the flag's weakest regiment; undefined when the flag has none. "Send Regiment Home" with
 * one, "Send Weakest Home" when one is hurt, "Send One Home" when all are whole. `homeLost` says whether a
 * regiment's home has fallen: it walks to a town with room instead (owner 2026-12-27; the sim picks which).
 */
export const sendWeakestHomeRow = (
  regiments: readonly FlagRegiment[] | undefined,
  homeLost: (regiment: FlagRegiment) => boolean = () => false
): { label: string; cost: string; detail: string } | undefined => {
  const weakest = weakestFlagRegiment(regiments);
  if (!weakest || !regiments) return undefined;
  const size = Math.round(weakest.size);
  const hurt = size < REGIMENT_SIZE;
  const lost = homeLost(weakest);
  const home = lost ? "a town with room" : `(${weakest.homeX}, ${weakest.homeY})`;
  const way = lost ? `to ${home}; its own home fell` : `back to its home at ${home}`;
  if (regiments.length === 1) {
    return { label: "Send Regiment Home", cost: `to ${home}`, detail: `Send this flag's regiment ${way}. The flag stays, empty.` };
  }
  return {
    label: hurt ? "Send Weakest Home" : "Send One Home",
    cost: hurt ? `${size} of ${REGIMENT_SIZE} · to ${home}` : `to ${home}`,
    detail: `Send ${hurt ? `the weakest regiment (${size} of ${REGIMENT_SIZE})` : "one regiment"} ${way}. The flag keeps the rest.`
  };
};

/** The regiments standing on your flags: they still count against their home's capacity. */
export const ownFlagRegiments = (state: { me: string; tiles?: ReadonlyMap<string, { muster?: { ownerId: string; regiments?: FlagRegiment[] | undefined } | undefined }> | undefined }): FlagRegiment[] => {
  const out: FlagRegiment[] = [];
  for (const tile of state.tiles?.values() ?? []) if (tile.muster?.ownerId === state.me && tile.muster.regiments) out.push(...tile.muster.regiments);
  return out;
};
