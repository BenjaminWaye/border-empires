// The regiments standing on a muster flag (owner 2026-12-23: "I want to see the health of each regiment on the
// flag"). A regiment that reaches a flag used to dissolve into its manpower; now it stays a regiment on the flag
// (MusterState.regiments), its strength still counted in the flag's `amount`. An attack sends whole regiments
// (regiment-flag-sizing.ts), so its losses come off the ones it sent, front of the line first, in proportion to
// their strength; a regiment worn below 1 is gone. Whatever else takes manpower off a flag takes it off the last
// regiments, so the regiments never add up to more than the flag holds.

export type FlagRegiment = {
  id: string;
  /** The town or AFC it was raised at: where Disband sends it home. */
  homeX: number;
  homeY: number;
  size: number;
  /** Worn out and recovering: it sits out the flag's battles until it is whole (sim regiment-flag-rest.ts). */
  resting?: true;
};

const round = (value: number): number => Math.round(value * 10) / 10;

/** Total strength of a flag's regiments. */
export const flagRegimentsTotal = (regiments: readonly FlagRegiment[] | undefined): number =>
  round((regiments ?? []).reduce((sum, regiment) => sum + regiment.size, 0));

/**
 * What an attack sending `count` of the flag's regiments commits: the strength of the first `count`, hurt or
 * not, so a worn regiment still counts as one (review 2026-12-25: an 85-strength regiment could never cover a
 * "1 regiment" need sized as 100). Undefined when the flag holds fewer than `count`.
 */
export const flagRegimentsStrength = (regiments: readonly FlagRegiment[] | undefined, count: number): number | undefined =>
  regiments && regiments.length >= count ? flagRegimentsTotal(regiments.slice(0, count)) : undefined;

/** How many of the front regiments an attack that committed `committed` sent: until their strength covers it. */
export const sentRegimentCount = (regiments: readonly FlagRegiment[], committed: number): number => {
  let covered = 0;
  for (let index = 0; index < regiments.length; index += 1) {
    covered = round(covered + regiments[index]!.size);
    if (covered >= committed - 0.05) return index + 1;
  }
  return regiments.length;
};

/** Drops regiments worn below 1. */
const alive = (regiments: readonly FlagRegiment[]): FlagRegiment[] => regiments.filter((regiment) => regiment.size >= 1);

/**
 * The flag's regiments after an attack that committed `committed` lost `loss`. It sent the front regiments
 * whose strength covers the commitment (sentRegimentCount, at least one); they share the loss by strength.
 */
export const flagRegimentsAfterLoss = (regiments: readonly FlagRegiment[], loss: number, committed: number | undefined): FlagRegiment[] => {
  if (loss <= 0 || regiments.length === 0) return [...regiments];
  const sentCount = Math.max(1, sentRegimentCount(regiments, committed ?? loss));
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

/**
 * The regiments of a flag holding `amount` after an attack that committed `committed` lost `loss`. Manpower on the
 * flag that is in no regiment (an AI House's flag fills from its pool too) is sent first, and each side of the
 * commitment pays its share of the loss.
 */
export const flagRegimentsAfterSpend = (regiments: readonly FlagRegiment[], amount: number, loss: number, committed: number): FlagRegiment[] => {
  const loose = Math.max(0, round(amount - flagRegimentsTotal(regiments)));
  const fromRegiments = round(Math.max(0, committed - loose));
  const share = committed > 0 ? round((Math.min(loss, committed) * fromRegiments) / committed) : 0;
  return fitFlagRegiments(flagRegimentsAfterLoss(regiments, share, fromRegiments), amount - loss);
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

/**
 * Regiments raised at (x, y) that still exist, on a flag or not: a home's capacity counts them all, so a town
 * can't train past it by sending each one to a flag, and Disband never brings back more than it holds
 * (review 2026-12-25). `onFlags` are the House's flag regiments.
 */
export const homedRegimentCount = (
  playerRegiments: readonly { homeX: number; homeY: number }[] | undefined,
  onFlags: readonly FlagRegiment[],
  x: number,
  y: number
): number =>
  [...(playerRegiments ?? []), ...onFlags].filter((regiment) => regiment.homeX === x && regiment.homeY === y).length;
