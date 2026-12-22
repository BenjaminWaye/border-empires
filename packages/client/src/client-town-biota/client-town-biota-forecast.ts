// Will a town be Unruly once upgraded? From what the client already holds: the per-town supply
// (ManpowerBreakdown.biotaTowns, listed in allocation order, oldest first), the developed biota site count
// (resourceSlots.bonusSupply) and the town's own Vivaria at the new tier.
//
// The simulation hands site biota to towns oldest settled first. The client knows that order for the towns in the
// list, but not where a town the list doesn't hold yet (a Town becoming a City: a Town needs no biota) falls, and
// that town may be older than listed ones and take their biota. So nothing is guessed: when every town's site need
// after the upgrade fits the sites, there is no warning; when it doesn't, the warning says the sites are short and
// some town may go Unruly, and says this town will only when it would be short in any order.

import { BIOTA_SLOTS_PER_SITE, biotaSlotsNeededForTier, biotaSlotsNeededFromSites, type PopulationTier } from "@border-empires/shared";
import type { BiotaTownStatus } from "@border-empires/sim-protocol";

/**
 * `town`: the upgraded town is short of biota whatever the order (`received` is the most it could get).
 * `shared`: the towns sharing the sites need `shortBy` more slots than there are; which one goes Unruly depends on
 * an order the client can't see.
 */
export type NextTierBiotaShortfall =
  | { readonly kind: "town"; readonly received: number; readonly needed: number }
  | { readonly kind: "shared"; readonly shortBy: number };

/**
 * The biota outlook for the town at `targetTier`; undefined when every town would be supplied, or that is unknown.
 * `vivaria`: the town's active Vivaria at `targetTier` (its ring and assignment change with the tier). Without it a
 * listed town's current Vivarium count is used and an unlisted town gets no forecast.
 */
export const nextTierBiotaShortfall = (
  tileKey: string,
  targetTier: PopulationTier,
  biotaTowns: readonly BiotaTownStatus[] | undefined,
  biotaSites: number,
  vivaria?: number
): NextTierBiotaShortfall | undefined => {
  const needed = biotaSlotsNeededForTier(targetTier);
  if (needed <= 0) return undefined;
  const listed = biotaTowns ?? [];
  const selfIndex = listed.findIndex((entry) => entry.tileKey === tileKey);
  const self = selfIndex >= 0 ? listed[selfIndex] : undefined;
  const localNow = self?.local ?? 0;
  // A listed town's `local` is min(need, Vivaria): at the need there may be more Vivaria than it shows.
  if (vivaria === undefined && (!self || (localNow > 0 && localNow >= self.needed))) return undefined;
  const ownVivaria = vivaria ?? localNow;
  // Never fewer site slots than the towns already draw (a stale site count would invent a shortfall).
  const drawn = listed.reduce((sum, entry) => sum + entry.received - (entry.local ?? 0), 0);
  const slots = Math.max(Math.max(0, biotaSites) * BIOTA_SLOTS_PER_SITE, drawn);
  const siteNeedOf = (entry: BiotaTownStatus): number => Math.max(0, entry.needed - (entry.local ?? 0));
  const selfFromSites = biotaSlotsNeededFromSites(targetTier, ownVivaria);
  const othersFromSites = listed.reduce((sum, entry, index) => sum + (index === selfIndex ? 0 : siteNeedOf(entry)), 0);
  const shortBy = othersFromSites + selfFromSites - slots;
  if (shortBy <= 0) return undefined;
  // The most this town can get: all it needs from the sites left after the towns known to draw before it
  // (for a town not in the list, none are known to).
  let remaining = slots;
  for (const entry of selfIndex >= 0 ? listed.slice(0, selfIndex) : []) remaining -= Math.min(siteNeedOf(entry), remaining);
  const received = needed - selfFromSites + Math.min(selfFromSites, remaining);
  return received < needed ? { kind: "town", received, needed } : { kind: "shared", shortBy };
};

/** Upgrade-offer warning: "Will be Unruly: needs sedative biota (1 of 3)", or the shared-sites shortfall. */
export const nextTierUnrulyWarning = (shortfall: NextTierBiotaShortfall | undefined): string | undefined =>
  !shortfall
    ? undefined
    : shortfall.kind === "town"
      ? `Will be Unruly: needs sedative biota (${shortfall.received} of ${shortfall.needed})`
      : `Biota short by ${shortfall.shortBy}: a town may go Unruly`;
