// Sedative biota on the town screen: a City, Great City or Monumental City needs
// biota slots, and a town short of them is unruly and gives less of its tier's
// manpower and Coin, in proportion to the share of its need met
// (ManpowerBreakdown.biotaTowns, biota-town-output.ts). The screen shows how
// many slots it gets; the manpower card uses the blended figures.

import { BIOTA_SLOTS_PER_SITE, RESOURCE_NETWORKS, STRUCTURE_DISPLAY_NAMES, TECH_REQUIREMENTS_BY_STRUCTURE, VIVARIUM_BIOTA_SLOTS, type PopulationTier } from "@border-empires/shared";
import { biotaAlertHtml, biotaMissingText, unrulyTagHtml } from "./client-hud-v2-town-biota-fix.js";
import { displayTownPopulationTierLabel } from "../client-town-growth/client-town-growth.js";
import type { BiotaTownStatus } from "@border-empires/sim-protocol";
import type { BiotaStep, VivariumPlots } from "./client-hud-v2-town-biota-steps.js";

export type TownBiota = {
  /** Set while the town is short: the manpower card's note. */
  unrulyNote?: string;
  /** Set while the town is short: what it is missing and the one-tap fix, shown right under the town's name. */
  alertHtml?: string;
  /** Set while the town is short: the "Unruly 0/3" tag beside its tier. */
  tagHtml?: string;
  /** "Town bonuses" row; empty for a town that needs no biota. */
  rowHtml: string;
};

const esc = (text: string): string =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const pips = (received: number, needed: number): string => "●".repeat(received) + "○".repeat(Math.max(0, needed - received));

const { building, buildingName } = RESOURCE_NETWORKS.LUXURY_BIOTA;
// The building name opens its info card (what it is, where it goes, which tech unlocks it); see manifestClick.
const estateLink = `<button type="button" class="inline-info-link" data-v2-info-structure="${building}" title="About ${esc(buildingName)}">${esc(buildingName)}</button>`;
const vivariumLink = `<button type="button" class="inline-info-link" data-v2-info-structure="VIVARIUM" title="About ${esc(STRUCTURE_DISPLAY_NAMES.VIVARIUM)}">${esc(STRUCTURE_DISPLAY_NAMES.VIVARIUM)}</button>`;
const gotoLink = (x: number, y: number): string => `<button type="button" class="inline-info-link" data-v2-town-goto="${x},${y}" title="Show on map">(${x}, ${y})</button>`;

const VIVARIUM_TECH = TECH_REQUIREMENTS_BY_STRUCTURE.VIVARIUM!;
const censusLink = `<button type="button" class="inline-info-link" data-view-tech="${esc(VIVARIUM_TECH)}">Census Office</button>`;
/** All plots full read as a dead end (playtest 2026-12-06): say what makes room. */
const VIVARIUM_PLOT_NOTE: Record<VivariumPlots, string> = {
  open: "",
  garrison: " · claim and garrison a plot first",
  full: " · every plot is taken: remove a building to make room"
};

// Matches networkBiomePriority (resource-network-biomes.ts): grass-family biomes, jungle and marsh preferred.
const HABITAT = "grows in grassland, plains, jungle and marsh";

/** One line per next step; links open the tech, the Estate's info card, or the site on the map. */
const stepHtml = (step: BiotaStep): string => {
  switch (step.kind) {
    case "research": return `Research <button type="button" class="inline-info-link" data-view-tech="${esc(step.techId)}">${esc(step.techName)}</button>`;
    case "taken": return `${step.slots} ${step.slots === 1 ? "slot goes" : "slots go"} to towns held longer`;
    case "build": return `Build a ${estateLink} (+${BIOTA_SLOTS_PER_SITE} slots) on your biota at ${gotoLink(step.x, step.y)}`;
    case "owned": return `Your biota at ${gotoLink(step.x, step.y)}`;
    case "garrison": return `Garrison your biota at ${gotoLink(step.x, step.y)}`;
    case "inactive": return `${estateLink} inactive at ${gotoLink(step.x, step.y)}`;
    case "building": return `${estateLink} going up at ${gotoLink(step.x, step.y)}`;
    case "capture": return `Nearest biota ${gotoLink(step.x, step.y)}`;
    case "search": return `No biota seen yet · ${HABITAT}`;
    case "more": return `Capture more biota · ${HABITAT}`;
    case "vivarium": {
      const or = step.lead ? "" : "Or ";
      const gives = `(+${VIVARIUM_BIOTA_SLOTS} slot each)`;
      if (!step.researched) return `${or ? "Or research" : "Research"} ${censusLink} for a ${vivariumLink} ${gives}`;
      return `${or ? "Or build" : "Build"} a ${vivariumLink} on this town's support tiles ${gives}${step.plots ? VIVARIUM_PLOT_NOTE[step.plots] : ""}`;
    }
  }
};

export const townBiota = (tier: PopulationTier, status: BiotaTownStatus | undefined, steps: readonly BiotaStep[] = []): TownBiota => {
  if (!status || status.needed <= 0) return { rowHtml: "" };
  const short = status.received < status.needed;
  const local = status.local ? ` (${status.local} from Vivaria)` : "";
  const head = `${pips(status.received, status.needed)} ${status.received} of ${status.needed}${local}`;
  // The simulation's own figures (buildings and focus included); an older server sends none, and the row says what it means instead.
  const missing = short ? biotaMissingText(status) : undefined;
  const effect = status.received === 0 ? "Gives a Town's manpower and Coin" : `Gives part of a ${displayTownPopulationTierLabel(tier)}'s extra manpower and Coin`;
  // The Unruly alert above says what is missing; the row repeats only the count (and what it means, when no figures came).
  const detail = short ? (missing ? head : `${head} · ${effect}`) : `${head} · Full manpower and Coin`;
  const stepLines = short ? steps.map((step) => `<span class="v2t-built-mods v2t-biota-step">${stepHtml(step)}</span>`).join("") : "";
  const rowHtml = `<div class="v2t-built"><span><span class="v2t-built-name">${short ? "Unruly · sedative biota" : "Sedative biota"}</span><span class="v2t-built-mods"><span class="v2t-mod-${short ? "negative" : "positive"}">${esc(detail)}</span></span>${stepLines}</span></div>`;
  if (!short) return { rowHtml };
  const cap = Math.round(status.missingCap ?? 0);
  return { unrulyNote: cap > 0 ? `Unruly · missing ${cap.toLocaleString("en-US")} cap` : "Unruly · short of biota", alertHtml: biotaAlertHtml(status, steps), tagHtml: unrulyTagHtml(status), rowHtml };
};
