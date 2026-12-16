import {
  BIOTA_SLOTS_PER_SITE, NETWORK_RESOURCES, RESOURCE_NETWORKS, salvageArmsMultiplier,
  type NetworkResource, type NetworkSupplyStatus
} from "@border-empires/shared";
import type { BiotaTownStatus } from "@border-empires/sim-protocol";
import { empireBiota, empireBiotaStatusText, type EmpireBiota } from "../client-town-biota/client-empire-biota.js";

/** Biota: slots in use of those held, and how many are spare or missing empire-wide. */
const biotaRow = (sites: number, biota: EmpireBiota): string => {
  const status = empireBiotaStatusText(biota);
  // Trades move whole sites, so only a site whose 2 slots are both spare can go without leaving a town Unruly.
  const tradeable = Math.floor(biota.spare / BIOTA_SLOTS_PER_SITE);
  const trade = tradeable > 0 ? ` · ${tradeable} ${tradeable === 1 ? "site" : "sites"} free to trade` : "";
  const note = biota.short > 0 ? `${status} · capture and develop more biota, or trade for it` : `${status}${trade}`;
  return `<div class="economy-line" data-network-row="LUXURY_BIOTA"><span>${RESOURCE_NETWORKS.LUXURY_BIOTA.name} ×${sites}<small>${note}</small></span><strong>${biota.used} / ${biota.slots} used</strong></div>`;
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
