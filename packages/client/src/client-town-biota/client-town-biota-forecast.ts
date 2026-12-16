// Will a town be Unruly once upgraded? Re-runs the simulation's own biota
// allocation (allocateBiotaSlots, frontier-resource-effects.ts) with the town
// at its next tier, from what the client already holds: the per-town supply
// (ManpowerBreakdown.biotaTowns, listed in allocation order, oldest first) and
// the developed biota site count (resourceSlots.bonusSupply).
//
// Only a certain shortfall is reported. A town whose current need is fully
// covered by its own Vivaria may have more of them than that need shows, so its
// next-tier supply is unknown and no warning is given; a town not yet in the
// list (a Town becoming a City) has no known place in the order or Vivarium count.

import { BIOTA_SLOTS_BY_TIER, BIOTA_SLOTS_PER_SITE, allocateBiotaSlots, biotaSlotsNeededForTier, type BiotaTown, type PopulationTier } from "@border-empires/shared";
import type { BiotaTownStatus } from "@border-empires/sim-protocol";

export type NextTierBiotaShortfall = { readonly received: number; readonly needed: number };

const tierForNeed = (needed: number): PopulationTier | undefined =>
  (Object.keys(BIOTA_SLOTS_BY_TIER) as PopulationTier[]).find((tier) => BIOTA_SLOTS_BY_TIER[tier] === needed);

/** The town's biota supply at `targetTier` when it would fall short of the need; undefined when it would be fully supplied or that is unknown. */
export const nextTierBiotaShortfall = (
  tileKey: string,
  targetTier: PopulationTier,
  biotaTowns: readonly BiotaTownStatus[] | undefined,
  biotaSites: number
): NextTierBiotaShortfall | undefined => {
  const needed = biotaSlotsNeededForTier(targetTier);
  if (needed <= 0 || !biotaTowns) return undefined;
  const self = biotaTowns.find((entry) => entry.tileKey === tileKey);
  if (!self) return undefined;
  const local = self.local ?? 0;
  // local = min(need, Vivaria): below the need it is the exact Vivarium count; at the need there may be more.
  if (local >= self.needed && local > 0) return undefined;
  const towns: BiotaTown[] = [];
  for (const [index, entry] of biotaTowns.entries()) {
    const tier = entry.tileKey === tileKey ? targetTier : tierForNeed(entry.needed);
    if (!tier) return undefined;
    // heldSince = list position keeps the simulation's oldest-first order.
    towns.push({ key: entry.tileKey, tier, heldSince: index, ...(entry.local ? { vivaria: entry.local } : {}) });
  }
  // Never fewer site slots than the towns already draw (a stale site count would invent a shortfall).
  const drawn = biotaTowns.reduce((sum, entry) => sum + entry.received - (entry.local ?? 0), 0);
  const slots = Math.max(Math.max(0, biotaSites) * BIOTA_SLOTS_PER_SITE, drawn);
  const supply = allocateBiotaSlots(towns, slots).get(tileKey);
  return supply && supply.received < supply.needed ? { received: supply.received, needed: supply.needed } : undefined;
};

/** Upgrade-offer warning: "Will be Unruly: needs sedative biota (1 of 3)". */
export const nextTierUnrulyWarning = (shortfall: NextTierBiotaShortfall | undefined): string | undefined =>
  shortfall ? `Will be Unruly: needs sedative biota (${shortfall.received} of ${shortfall.needed})` : undefined;
