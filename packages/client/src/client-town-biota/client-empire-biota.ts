// Empire-wide sedative biota: how many slots your developed biota sites (trades
// included) give, how many your Cities and larger towns need from them, and how
// many are spare. Spare slots are what an upgrade can draw on: a City becoming
// a Great City needs BIOTA_SLOTS_BY_TIER.GREAT_CITY − CITY more (2), so this is
// the figure to check before upgrading (playtest 2026-12-15).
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

/** More slots a City needs once it becomes a Great City. */
export const GREAT_CITY_EXTRA_BIOTA_SLOTS = BIOTA_SLOTS_BY_TIER.GREAT_CITY - BIOTA_SLOTS_BY_TIER.CITY;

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

const plural = (count: number, one: string, many: string): string => `${count} ${count === 1 ? one : many}`;

/** "2 spare · room for 1 Great City", "Short 2 slots", or "All in use". */
export const empireBiotaStatusText = (biota: EmpireBiota): string => {
  if (biota.short > 0) return `Short ${plural(biota.short, "slot", "slots")}`;
  if (biota.spare <= 0) return "All in use";
  const upgrades = Math.floor(biota.spare / GREAT_CITY_EXTRA_BIOTA_SLOTS);
  return `${biota.spare} spare${upgrades > 0 ? ` · room for ${plural(upgrades, "Great City", "Great Cities")}` : ""}`;
};

/** Longer explanation for a tooltip or note. */
export const empireBiotaHint = (biota: EmpireBiota): string =>
  `Sedative biota: ${biota.used} of ${biota.slots} slots in use (${biota.needed} needed). ` +
  `Each developed biota site gives ${BIOTA_SLOTS_PER_SITE} slots. A City needs ${BIOTA_SLOTS_BY_TIER.CITY}, a Great City ${BIOTA_SLOTS_BY_TIER.GREAT_CITY} ` +
  `and a Metropolis ${BIOTA_SLOTS_BY_TIER.METROPOLIS}; a town short of its need is Unruly and gives less manpower and Coin.`;
