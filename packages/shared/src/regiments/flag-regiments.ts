// The regiments standing on a muster flag (owner 2026-12-23: "I want to see the health of each regiment on the
// flag"). A regiment that reaches a flag used to dissolve into its manpower; now it stays a regiment on the flag
// (MusterState.regiments), its strength still counted in the flag's `amount`. An attack sends whole regiments
// (regiment-flag-sizing.ts), the strongest first, so its losses come off the ones it sent, in proportion to
// their strength; a regiment worn below 1 is gone. Open land (FRONTIER_ATTACK_MUSTER_COST a tile) is paid by the most
// worn regiment. Both used to take the front of the line: an attack's own land wore the front two down to 105, they were
// sent into its battle at 50%, and the sheet had promised 96% (six-player playtest 2026-12-29, pt-predator).
// Whatever else takes manpower off a flag takes it off the last regiments, so the regiments never add up to more than
// the flag holds.
import { FRONTIER_ATTACK_MUSTER_COST } from "../config.js";

export type FlagRegiment = {
  id: string;
  /** The town or AFC it was raised at: where Disband sends it home. */
  homeX: number;
  homeY: number;
  size: number;
  /** Worn out and recovering: it sits out the flag's battles until it is whole (sim regiment-flag-rest.ts). */
  resting?: true;
  /** Battles won (regiment-tactics.ts): what its rank comes from. */
  wins?: number;
  /** The number it goes by in its House: "3rd". */
  no?: number;
};

const round = (value: number): number => Math.round(value * 10) / 10;

/** Total strength of a flag's regiments. */
export const flagRegimentsTotal = (regiments: readonly FlagRegiment[] | undefined): number =>
  round((regiments ?? []).reduce((sum, regiment) => sum + regiment.size, 0));

/** Strongest first, then the most battles won; equal ones keep their place in line. */
const byStrength = (regiments: readonly FlagRegiment[]): FlagRegiment[] => [...regiments].sort((a, b) => b.size - a.size || (b.wins ?? 0) - (a.wins ?? 0));

/**
 * What an attack sending `count` of the flag's regiments commits: the strength of its strongest `count`, hurt or
 * not, so a worn regiment still counts as one (review 2026-12-25: an 85-strength regiment could never cover a
 * "1 regiment" need sized as 100). Undefined when the flag holds fewer than `count`.
 */
export const flagRegimentsStrength = (regiments: readonly FlagRegiment[] | undefined, count: number): number | undefined =>
  regiments && regiments.length >= count ? flagRegimentsTotal(byStrength(regiments).slice(0, count)) : undefined;

/** How many of the strongest regiments an attack that committed `committed` sent: until their strength covers it. */
export const sentRegimentCount = (regiments: readonly FlagRegiment[], committed: number): number => {
  const line = byStrength(regiments);
  let covered = 0;
  for (let index = 0; index < line.length; index += 1) {
    covered = round(covered + line[index]!.size);
    if (covered >= committed - 0.05) return index + 1;
  }
  return line.length;
};

/**
 * The regiments an attack committing `committed` sends from a flag holding `amount`. Manpower in no regiment (an AI
 * House's flag) goes first; open land sends none.
 */
export const flagRegimentsSent = (regiments: readonly FlagRegiment[] | undefined, amount: number, committed: number): FlagRegiment[] => {
  if (!regiments?.length || committed <= FRONTIER_ATTACK_MUSTER_COST) return [];
  const fromRegiments = round(committed - Math.max(0, round(amount - flagRegimentsTotal(regiments))));
  return fromRegiments > 0 ? byStrength(regiments).slice(0, sentRegimentCount(regiments, fromRegiments)) : [];
};

/** Drops regiments worn below 1. */
const alive = (regiments: readonly FlagRegiment[]): FlagRegiment[] => regiments.filter((regiment) => regiment.size >= 1);

/**
 * The flag's regiments after an attack that committed `committed` lost `loss`. It sent the strongest regiments
 * whose strength covers the commitment (sentRegimentCount, at least one); they share the loss by strength.
 */
export const flagRegimentsAfterLoss = (regiments: readonly FlagRegiment[], loss: number, committed: number | undefined): FlagRegiment[] => {
  if (loss <= 0 || regiments.length === 0) return [...regiments];
  const sentCount = Math.max(1, sentRegimentCount(regiments, committed ?? loss));
  const sent = byStrength(regiments).slice(0, sentCount);
  const sentTotal = sent.reduce((sum, regiment) => sum + regiment.size, 0);
  // The sent regiments share what they can take, by strength; the last of them takes the rounding.
  const sentLoss = Math.min(loss, sentTotal);
  let left = sentLoss;
  const hurt = new Map(sent.map((regiment, index) => {
    const share = index === sent.length - 1 ? left : Math.min(regiment.size, round((sentLoss * regiment.size) / sentTotal));
    left = round(left - share);
    return [regiment, { ...regiment, size: round(regiment.size - share) }] as const;
  }));
  // A loss beyond what was sent (it shouldn't happen) comes off the last regiments.
  return fitFlagRegiments(alive(regiments.map((regiment) => hurt.get(regiment) ?? regiment)), flagRegimentsTotal(regiments) - loss);
};

/** Open land takes no regiment below this while another can pay: where a march would rest it (MARCH_REGIMENT_REST_BELOW). */
export const REGIMENT_LAND_PAY_FLOOR = 30;

/**
 * The flag's regiments after paying `cost` for open land: the most worn one pays, then the next, so a battle still gets
 * whole ones. Each pays down to REGIMENT_LAND_PAY_FLOOR first, and only an army worn that far pays with its last:
 * 27 tiles of walking had used up two whole regiments, and their House took it for a battle (round 21, pt-warlord).
 */
const flagRegimentsAfterLand = (regiments: readonly FlagRegiment[], cost: number): FlagRegiment[] => {
  let left = cost;
  const line = byStrength(regiments).reverse();
  const sizes = new Map(line.map((regiment) => [regiment, regiment.size]));
  for (const floor of [REGIMENT_LAND_PAY_FLOOR, 0]) {
    for (const regiment of line) {
      const size = sizes.get(regiment)!;
      const share = Math.min(Math.max(0, round(size - floor)), left);
      left = round(left - share);
      sizes.set(regiment, round(size - share));
    }
  }
  return alive(regiments.map((regiment) => ({ ...regiment, size: sizes.get(regiment)! })));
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
  // Only open land commits this little: a battle or a camp takes whole regiments.
  const after = committed <= FRONTIER_ATTACK_MUSTER_COST ? flagRegimentsAfterLand(regiments, share) : flagRegimentsAfterLoss(regiments, share, fromRegiments);
  return fitFlagRegiments(after, amount - loss);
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
