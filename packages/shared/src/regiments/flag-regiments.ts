// The regiments standing on a muster flag (owner 2026-12-23: "I want to see the health of each regiment on the
// flag"). A regiment that reaches a flag used to dissolve into its manpower; now it stays a regiment on the flag
// (MusterState.regiments), its strength still counted in the flag's `amount`. An attack sends whole regiments
// (regiment-flag-sizing.ts), so its losses come off the ones it sent, front of the line first, in proportion to
// their strength; a regiment worn below 1 is gone. Whatever else takes manpower off a flag takes it off the last
// regiments, so the regiments never add up to more than the flag holds.
import { REGIMENT_SIZE } from "./regiments.js";

export type FlagRegiment = {
  id: string;
  /** The town or AFC it was raised at: where Disband sends it home. */
  homeX: number;
  homeY: number;
  size: number;
};

const round = (value: number): number => Math.round(value * 10) / 10;

/** Total strength of a flag's regiments. */
export const flagRegimentsTotal = (regiments: readonly FlagRegiment[] | undefined): number =>
  round((regiments ?? []).reduce((sum, regiment) => sum + regiment.size, 0));

/** Drops regiments worn below 1. */
const alive = (regiments: readonly FlagRegiment[]): FlagRegiment[] => regiments.filter((regiment) => regiment.size >= 1);

/**
 * The flag's regiments after an attack that committed `committed` lost `loss`. It sent the first
 * ceil(committed / REGIMENT_SIZE) regiments (at least one); they share the loss by strength.
 */
export const flagRegimentsAfterLoss = (regiments: readonly FlagRegiment[], loss: number, committed: number | undefined): FlagRegiment[] => {
  if (loss <= 0 || regiments.length === 0) return [...regiments];
  const sentCount = Math.min(regiments.length, Math.max(1, Math.ceil((committed ?? loss) / REGIMENT_SIZE)));
  const sent = regiments.slice(0, sentCount);
  const sentTotal = sent.reduce((sum, regiment) => sum + regiment.size, 0);
  // The sent regiments share what they can take, by strength; the last of them takes the rounding.
  const sentLoss = Math.min(loss, sentTotal);
  let left = sentLoss;
  const hurt = sent.map((regiment, index) => {
    const share = index === sent.length - 1 ? left : Math.min(regiment.size, round((sentLoss * regiment.size) / sentTotal));
    left = round(left - share);
    return { ...regiment, size: round(regiment.size - share) };
  });
  // A loss beyond what was sent (it shouldn't happen) comes off the last regiments.
  return fitFlagRegiments(alive([...hurt, ...regiments.slice(sentCount)]), flagRegimentsTotal(regiments) - loss);
};

/** Trims the last regiments so their strength is at most `amount` (what the flag holds). */
export const fitFlagRegiments = (regiments: readonly FlagRegiment[], amount: number): FlagRegiment[] => {
  let excess = round(flagRegimentsTotal(regiments) - Math.max(0, amount));
  if (excess <= 0) return [...regiments];
  const out = regiments.map((regiment) => ({ ...regiment }));
  for (let index = out.length - 1; index >= 0 && excess > 0; index -= 1) {
    const regiment = out[index]!;
    const take = Math.min(regiment.size, excess);
    regiment.size = round(regiment.size - take);
    excess = round(excess - take);
  }
  return alive(out);
};
