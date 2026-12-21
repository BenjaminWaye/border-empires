// Empire-wide sedative biota: how many slots your developed biota sites (trades
// included) give, how many your Cities and larger towns need from them, and how
// many are spare or missing. Spare slots are what an upgrade (City to Great
// City, Great City to Monumental City) can draw on (playtest 2026-12-15).
//
// Built from what the client already holds: ManpowerBreakdown.biotaTowns (each
// town's received/needed, Vivaria slots as `local`) and the developed biota site
// count (resourceSlots.bonusSupply.supply.LUXURY_BIOTA). Vivarium slots cover
// their own town only, so they are left out of both sides.

import { BIOTA_SLOTS_BY_TIER, BIOTA_SLOTS_PER_SITE } from "@border-empires/shared";
import type { BiotaTownStatus } from "@border-empires/sim-protocol";

export type EmpireBiota = {
  /** Slots your developed biota sites give. */
  readonly slots: number;
  /** Slots your towns need from sites (their need less what their Vivaria cover). */
  readonly needed: number;
  /** Slots your towns receive from sites. */
  readonly used: number;
  /** Slots no town draws on: room for upgrades. */
  readonly spare: number;
  /** Slots your towns need but don't get. */
  readonly short: number;
};

export const empireBiota = (biotaTowns: readonly BiotaTownStatus[] | undefined, biotaSites: number): EmpireBiota => {
  let needed = 0, used = 0;
  for (const town of biotaTowns ?? []) {
    const local = town.local ?? 0;
    needed += Math.max(0, town.needed - local);
    used += Math.max(0, town.received - local);
  }
  // Never fewer slots than the towns already draw (a stale site count would invent a shortfall).
  const slots = Math.max(Math.max(0, biotaSites) * BIOTA_SLOTS_PER_SITE, used);
  return { slots, needed, used, spare: slots - used, short: Math.max(0, needed - used) };
};

/** True when there is anything to show: biota held or needed. */
export const hasEmpireBiota = (biota: EmpireBiota): boolean => biota.slots > 0 || biota.needed > 0;

/** "4 spare" or "4 missing", empire-wide, like the other resources' free/short figure. */
export const empireBiotaStatusText = (biota: EmpireBiota): string =>
  biota.short > 0 ? `${biota.short} missing` : `${biota.spare} spare`;

/** Longer explanation for a tooltip or note. */
export const empireBiotaHint = (biota: EmpireBiota): string =>
  `Sedative biota: ${biota.used} of ${biota.slots} slots in use (${biota.needed} needed). ` +
  `Each developed biota site gives ${BIOTA_SLOTS_PER_SITE} slots. A City needs ${BIOTA_SLOTS_BY_TIER.CITY}, a Great City ${BIOTA_SLOTS_BY_TIER.GREAT_CITY} ` +
  `and a Monumental City ${BIOTA_SLOTS_BY_TIER.METROPOLIS}; a town short of its need is Unruly and gives less manpower and Coin.`;
