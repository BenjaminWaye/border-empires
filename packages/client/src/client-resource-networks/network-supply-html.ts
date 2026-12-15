import {
  NETWORK_RESOURCES, RESOURCE_NETWORKS, salvageArmsMultiplier,
  type NetworkResource, type NetworkSupplyStatus
} from "@border-empires/shared";
import type { BiotaTownStatus } from "@border-empires/sim-protocol";
import { empireBiota, empireBiotaStatusText, GREAT_CITY_EXTRA_BIOTA_SLOTS, type EmpireBiota } from "../client-town-biota/client-empire-biota.js";

const plural = (count: number, one: string, many: string): string => `${count} ${count === 1 ? one : many}`;

/** Biota: slots in use of those held, against what your towns need, and whether a Great City upgrade would be supplied. */
const biotaRow = (sites: number, biota: EmpireBiota): string => {
  const status = empireBiotaStatusText(biota);
  const note = biota.short > 0
    ? `${status}: your towns need ${biota.needed} · capture and develop more biota, or trade for it`
    : biota.spare > 0
      ? `${status} · a City needs ${GREAT_CITY_EXTRA_BIOTA_SLOTS} more to become a Great City · trade spares to a House that needs them`
      : `${status} · a City needs ${GREAT_CITY_EXTRA_BIOTA_SLOTS} more to become a Great City`;
  return `<div class="economy-line" data-network-row="LUXURY_BIOTA"><span>${RESOURCE_NETWORKS.LUXURY_BIOTA.name} ×${sites}<small>${note}</small></span><strong>${biota.used} / ${plural(biota.slots, "slot", "slots")} used</strong></div>`;
};

const salvageRow = (resource: NetworkResource, supply: number): string =>
  `<div class="economy-line"><span>${RESOURCE_NETWORKS[resource].name} ×${supply}<small>Each site holds loads you can ship to the Court</small></span><strong>+${Math.round((salvageArmsMultiplier(supply) - 1) * 100)}% attack and defense</strong></div>`;

/**
 * Economy panel: what each frontier resource you hold is doing for you. Biota is shown whenever any is held or
 * your towns need some (`biotaTowns`, ManpowerBreakdown.biotaTowns), so a shortfall shows even with no sites.
 */
export const networkSupplyHtml = (status: NetworkSupplyStatus | undefined, biotaTowns?: readonly BiotaTownStatus[]): string => {
  const rows = NETWORK_RESOURCES.map((resource) => {
    const supply = status?.supply[resource] ?? 0;
    if (RESOURCE_NETWORKS[resource].role === "BIOTA") {
      const biota = empireBiota(biotaTowns, supply);
      return supply > 0 || biota.needed > 0 ? biotaRow(supply, biota) : "";
    }
    return supply > 0 ? salvageRow(resource, supply) : "";
  }).filter(Boolean);
  if (!rows.length) return "";
  return `<section class="economy-detail-card card"><h3>Frontier resources</h3><small>Developed sites you hold, including trades</small>${rows.join("")}</section>`;
};
