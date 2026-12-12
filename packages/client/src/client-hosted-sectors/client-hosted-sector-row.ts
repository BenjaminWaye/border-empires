// One hosted sector's row in "My sectors" (client-hosted-sectors-panel.ts), and the names it is shown by.
import { HOSTED_SECTOR_MAP_SIZES, WORLD_HEIGHT, WORLD_WIDTH } from "@border-empires/shared";

import { fundingRowHtml } from "./client-hosted-sector-funding.js";
import { withdrawButtonHtml } from "./client-hosted-sector-withdrawal.js";
import type { HostedSectorSummary } from "./client-hosted-sectors-api.js";

export const escapeHtml = (value: string): string => value.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

const STATE_LABELS: Record<HostedSectorSummary["state"], string> = {
  awaiting_payment: "Waiting for payment",
  funding: "Being funded",
  creating: "Being prepared",
  open: "Open",
  ended: "Ended, open to look around",
  deleted: "Closed",
  cancelled: "Cancelled",
  refunded: "Refunded"
};

/** This build draws one map size; a sector of another size cannot be played in it. */
export const hostedSectorFitsThisBuild = (sector: Pick<HostedSectorSummary, "options">): boolean => {
  const size = HOSTED_SECTOR_MAP_SIZES[sector.options.mapSize];
  return size.worldWidth === WORLD_WIDTH && size.worldHeight === WORLD_HEIGHT;
};

export const hostedSectorTitle = (sector: Pick<HostedSectorSummary, "options">): string =>
  `${sector.options.mapStyle === "islands" ? "Islands" : "Continents"}, ${sector.options.mapSize} map`;

export const hostedSectorRowHtml = (sector: HostedSectorSummary, activeSectorId: string | undefined): string => {
  const title = hostedSectorTitle(sector);
  const status = sector.state === "creating" && sector.delayed ? "Taking longer than expected" : STATE_LABELS[sector.state];
  const enterable = sector.state === "open" || sector.state === "ended";
  const invitable = sector.role === "host" && (sector.state === "awaiting_payment" || sector.state === "funding" || sector.state === "creating" || sector.state === "open");
  const hostActions = `${sector.role === "host" && sector.state === "awaiting_payment" && sector.checkoutUrl ? `<button type="button" class="panel-btn" data-hosted-sector-pay="${escapeHtml(sector.sectorId)}">Pay</button>` : ""}${invitable ? `<button type="button" class="panel-btn" data-hosted-sector-invite="${escapeHtml(sector.sectorId)}">Invite</button>` : ""}${sector.canWithdraw ? withdrawButtonHtml(sector.sectorId) : ""}`;
  const action = sector.sectorId === activeSectorId
    ? `<span class="hosted-sector-here">You are here</span>`
    : !enterable
      ? sector.state === "creating" ? `<span class="hosted-sector-note">Enter appears when it opens.</span>` : ""
      : hostedSectorFitsThisBuild(sector)
        ? `<button type="button" class="panel-btn" data-hosted-sector-enter="${escapeHtml(sector.sectorId)}">Enter</button>`
        : `<span class="hosted-sector-note">This map size can't be played here yet.</span>`;
  return `
    <li class="hosted-sector-row">
      <div>
        <strong>${escapeHtml(title)}</strong>
        <span class="hosted-sector-meta">${escapeHtml(status)} · ${sector.visibility === "open" ? "Anyone can land" : "Invite only"} · ${sector.members} of ${sector.humanPlaces} places taken${sector.role === "host" ? " · You host this sector" : ""}</span>
        ${fundingRowHtml(sector, Date.now())}
      </div>
      <div class="hosted-sector-actions">${hostActions}${action}</div>
    </li>`;
};
