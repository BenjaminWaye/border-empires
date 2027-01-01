// What the regiments a march sends are really worth. The march card quoted 85% for two whole regiments while the two on
// the flag had 40 men each (six-player playtest 2027-01-01, pt-oldphone).
import { REGIMENT_SIZE, flagRegimentsStrength, type FlagRegiment } from "@border-empires/shared";

type FlagTile = { muster?: { ownerId: string; regiments?: readonly FlagRegiment[] | undefined } | undefined };

/** The strength of the `need` strongest regiments on the flag; undefined when it holds fewer, or nothing worn. */
export const wornStrength = (flag: FlagTile | undefined, me: string, need: number): number | undefined => {
  const muster = flag?.muster;
  if (muster?.ownerId !== me) return undefined;
  const strength = flagRegimentsStrength(muster.regiments, need);
  return strength !== undefined && strength < need * REGIMENT_SIZE ? Math.round(strength) : undefined;
};

/** "Worn: 80 of 200 strong", once a tenth of them is missing. */
export const wornLine = (strength: number | undefined, need: number): string =>
  strength !== undefined && strength <= need * REGIMENT_SIZE * 0.9 ? `Worn: ${strength} of ${need * REGIMENT_SIZE} strong` : "";

/** A flag makes good its losses from the pool, which cost a player the manpower they were saving (the same round, pt-techtree). */
export const REPLACES_LOSSES_LINE = `Lost regiments are replaced · ${REGIMENT_SIZE} MP each`;
