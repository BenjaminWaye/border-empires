// Will a town be Unruly once upgraded? Re-runs the simulation's own biota
// allocation (allocateBiotaSlots, frontier-resource-effects.ts) with the town
// at its next tier, from what the client already holds: the per-town supply
// (ManpowerBreakdown.biotaTowns, listed in allocation order, oldest first) and
// the developed biota site count (resourceSlots.bonusSupply).
//
// A town already in the list is placed where the simulation has it. A town not
// yet in the list (a Town becoming a City: a Town needs no biota, so the
// simulation never lists it) is forecast from its own Vivaria and the biota the
// listed towns leave over, as the newest town (it draws last); since its real
// place in the order is unknown, a shortfall it would avoid if it drew first is
// reported as only possible. A listed town whose current need its own Vivaria
// fully cover may have more of them than that need shows, so no warning is given.

import { BIOTA_SLOTS_BY_TIER, BIOTA_SLOTS_PER_SITE, allocateBiotaSlots, biotaSlotsNeededForTier, type BiotaTown, type PopulationTier } from "@border-empires/shared";
import type { BiotaTownStatus } from "@border-empires/sim-protocol";

/** `possible`: short only if the town draws after the towns already listed (its place in the order is unknown). */
export type NextTierBiotaShortfall = { readonly received: number; readonly needed: number; readonly possible?: true };

const tierForNeed = (needed: number): PopulationTier | undefined =>
  (Object.keys(BIOTA_SLOTS_BY_TIER) as PopulationTier[]).find((tier) => BIOTA_SLOTS_BY_TIER[tier] === needed);

/**
 * The town's biota supply at `targetTier` when it would fall short of the need; undefined when it would be fully
 * supplied or that is unknown. `unlistedVivaria` (the town's active Vivaria) lets a town the list doesn't hold yet
 * be forecast; without it such a town gets no forecast.
 */
export const nextTierBiotaShortfall = (
  tileKey: string,
  targetTier: PopulationTier,
  biotaTowns: readonly BiotaTownStatus[] | undefined,
  biotaSites: number,
  unlistedVivaria?: number
): NextTierBiotaShortfall | undefined => {
  const needed = biotaSlotsNeededForTier(targetTier);
  if (needed <= 0) return undefined;
  const listed = biotaTowns ?? [];
  const self = listed.find((entry) => entry.tileKey === tileKey);
  if (!self && unlistedVivaria === undefined) return undefined;
  const local = self?.local ?? 0;
  // local = min(need, Vivaria): below the need it is the exact Vivarium count; at the need there may be more.
  if (self && local >= self.needed && local > 0) return undefined;
  const towns: BiotaTown[] = [];
  for (const [index, entry] of listed.entries()) {
    const tier = entry.tileKey === tileKey ? targetTier : tierForNeed(entry.needed);
    if (!tier) return undefined;
    // heldSince = list position keeps the simulation's oldest-first order.
    towns.push({ key: entry.tileKey, tier, heldSince: index, ...(entry.local ? { vivaria: entry.local } : {}) });
  }
  // Never fewer site slots than the towns already draw (a stale site count would invent a shortfall).
  const drawn = listed.reduce((sum, entry) => sum + entry.received - (entry.local ?? 0), 0);
  const slots = Math.max(Math.max(0, biotaSites) * BIOTA_SLOTS_PER_SITE, drawn);
  const supplyAt = (heldSince: number): { received: number; needed: number } | undefined => {
    const unlisted: BiotaTown = { key: tileKey, tier: targetTier, heldSince, ...(unlistedVivaria ? { vivaria: unlistedVivaria } : {}) };
    return allocateBiotaSlots(self ? towns : [...towns, unlisted], slots).get(tileKey);
  };
  const supply = supplyAt(listed.length);
  if (!supply || supply.received >= supply.needed) return undefined;
  if (self) return { received: supply.received, needed: supply.needed };
  const first = supplyAt(-1);
  return first && first.received >= first.needed ? { received: supply.received, needed: supply.needed, possible: true } : { received: supply.received, needed: supply.needed };
};

/** Upgrade-offer warning: "Will be Unruly: needs sedative biota (1 of 3)". */
export const nextTierUnrulyWarning = (shortfall: NextTierBiotaShortfall | undefined): string | undefined =>
  shortfall ? `${shortfall.possible ? "May" : "Will"} be Unruly: needs sedative biota (${shortfall.received} of ${shortfall.needed})` : undefined;
