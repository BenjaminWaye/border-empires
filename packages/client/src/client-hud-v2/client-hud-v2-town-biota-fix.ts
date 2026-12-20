// An Unruly town's headline on the town screen: what it needs, what that costs
// it, what sedative biota is and where it is, and the one thing to do about it,
// as a primary button. "Manpower and Coin 0% of the way from a Town's to a
// City's" told a playtester nothing, and nothing said what biota was or where
// to find it (owner, 2026-12-11).
//
// The missing manpower cap and Coin are the simulation's own figures
// (BiotaTownStatus.missingCap / missingGoldPerMinute), so a town's buildings
// and focus count; the client has no estimate of its own.

import type { NextTierBiotaShortfall } from "../client-town-biota/client-town-biota-forecast.js";
import { BIOTA_SLOTS_PER_SITE, RESOURCE_NETWORKS, TECH_REQUIREMENTS_BY_STRUCTURE, VIVARIUM_BIOTA_SLOTS, terrainAdjustedTownManpower, type PopulationTier } from "@border-empires/shared";
import type { BiotaTownStatus } from "@border-empires/sim-protocol";
import { townPopulationMultiplier } from "@border-empires/game-domain";
import { displayTownPopulationTierLabel } from "../client-town-growth/client-town-growth.js";
import type { BiotaStep } from "./client-hud-v2-town-biota-steps.js";

const esc = (text: string): string =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const fmt = (v: number): string => Math.round(v).toLocaleString("en-US");

/** "420 manpower cap and 720 Coin/day" from the simulation's figures; undefined when it sent none. */
export const biotaMissingText = (status: Pick<BiotaTownStatus, "missingCap" | "missingGoldPerMinute">): string | undefined => {
  const cap = Math.round(status.missingCap ?? 0);
  const coin = Math.round((status.missingGoldPerMinute ?? 0) * 1440);
  const parts = [...(cap > 0 ? [`${fmt(cap)} manpower cap`] : []), ...(coin > 0 ? [`${fmt(coin)} Coin/day`] : [])];
  return parts.length > 0 ? parts.join(" and ") : undefined;
};

const { glyph, buildingName } = RESOURCE_NETWORKS.LUXURY_BIOTA;
/** What sedative biota is and how it is supplied; habitat as networkBiomePriority (resource-network-biomes.ts). */
export const BIOTA_EXPLAINER = `Sedative biota (${glyph}) is a map resource that grows in grassland, plains, jungle and marsh. A ${buildingName} on one you have settled supplies ${BIOTA_SLOTS_PER_SITE} slots; a Vivarium on this town's support tiles covers ${VIVARIUM_BIOTA_SLOTS}.`;

type Need = { received: number; needed: number };
const shareOf = (s: Need | undefined): number => (!s || s.needed <= 0 ? 1 : Math.min(1, s.received / s.needed));

type Effect = "less" | "same" | "part";
/** Where a short town at `after` lands against `now`, on one of the tier curves (Town value plus the share met of the gap). */
const effectOf = (now: number, after: number): Effect => (after < now - 1e-6 ? "less" : after <= now + 1e-6 ? "same" : "part");

/**
 * The upgrade warning, without numbers the client can't know (buildings count, and only the simulation counts
 * them): whether the upgraded town would give less than now, the same, or only part of its new tier's gain, for
 * manpower (the tier table's base cap) and Coin (the tier's coin multiplier) each, as biota-town-output.ts blends them.
 */
export const upgradeBiotaWarning = (current: PopulationTier, target: PopulationTier, currentSupply: Need | undefined, outlook: NextTierBiotaShortfall): string => {
  // Which town goes short depends on an order the client can't see (client-town-biota-forecast.ts): no "will".
  if (outlook.kind === "shared") return `Biota short by ${outlook.shortBy} after the upgrade: a town may go Unruly`;
  const shortfall: Need = outlook;
  const blend = (value: (tier: PopulationTier) => number, tier: PopulationTier, share: number): number => value("TOWN") + (value(tier) - value("TOWN")) * share;
  const cap = (tier: PopulationTier): number => terrainAdjustedTownManpower(tier, undefined, false).cap;
  const effect = (value: (tier: PopulationTier) => number): Effect =>
    effectOf(blend(value, current, shareOf(currentSupply)), blend(value, target, shareOf(shortfall)));
  const label = displayTownPopulationTierLabel(target);
  const words = (e: Effect, what: string): string => (e === "less" ? `less ${what} than now` : e === "same" ? `no more ${what} than now` : `only part of a ${label}'s extra ${what}`);
  const manpower = effect(cap);
  const coin = effect(townPopulationMultiplier);
  const text = manpower === coin ? words(manpower, "manpower and Coin").replace("no more manpower and Coin", "no more manpower or Coin") : `${words(coin, "Coin")} and ${words(manpower, "manpower")}`;
  return `Will be Unruly as a ${label} (${shortfall.received} of ${shortfall.needed} sedative biota): ${text} until supplied`;
};

export type BiotaFix = { label: string; attrs: string };

/**
 * The first step one tap can act on, in the steps' own priority order. An Estate going up is not one (it may not
 * cover the whole need, so the next fix still shows), and the Vivarium is passed over while it has no plot to go on:
 * an ungarrisoned plot has the bar's own gold Garrison plots button.
 */
export const biotaFix = (steps: readonly BiotaStep[]): BiotaFix | undefined => {
  const goto = (label: string, x: number, y: number): BiotaFix => ({ label: `${label} (${x}, ${y})`, attrs: `data-v2-town-goto="${x},${y}"` });
  for (const step of steps) {
    switch (step.kind) {
      case "vivarium":
        if (!step.researched) return { label: "Research Census Office", attrs: `data-view-tech="${esc(TECH_REQUIREMENTS_BY_STRUCTURE.VIVARIUM!)}"` };
        if (step.plots === "full" || step.plots === "garrison") continue;
        return { label: "Build Vivarium", attrs: `data-v2-biota-build="build_vivarium"` };
      case "research": return { label: `Research ${step.techName}`, attrs: `data-view-tech="${esc(step.techId)}"` };
      case "build": return goto("Build Estate at", step.x, step.y);
      case "owned": return goto("Go to your biota", step.x, step.y);
      case "garrison": return goto("Garrison biota at", step.x, step.y);
      case "inactive": return goto("Go to idle Estate", step.x, step.y);
      case "capture": return goto("Capture biota at", step.x, step.y);
      default: continue;
    }
  }
  return undefined;
};

export const biotaFixButtonHtml = (fix: BiotaFix | undefined): string =>
  fix ? `<button type="button" class="v2s-btn v2s-btn-primary v2t-biota-fix" ${fix.attrs}>${esc(fix.label)}</button>` : "";

/** Where biota is: the site the steps name (yours first, else the nearest seen; Resources lens on), else the lens alone. */
export const biotaWhereHtml = (steps: readonly BiotaStep[], fix: BiotaFix | undefined): string => {
  const site = steps.find((step): step is Extract<BiotaStep, { x: number }> => "x" in step);
  const at = site ? `${site.x},${site.y}` : "";
  // The fix already goes to that tile: one button is enough.
  if (at && fix?.attrs.includes(`data-v2-town-goto="${at}"`)) return "";
  const label = site ? `Show biota at (${site.x}, ${site.y})` : "Show resources on the map";
  return `<button type="button" class="v2s-btn v2t-biota-where" data-v2-biota-lens="${at}">${esc(label)}</button>`;
};

/** An unruly town's headline: what it needs and is missing, what biota is, where it is, and the fix as the primary button. */
export const biotaAlertHtml = (status: BiotaTownStatus, steps: readonly BiotaStep[]): string => {
  const missing = biotaMissingText(status);
  const fix = biotaFix(steps);
  return `<div class="v2t-biota-alert"><span class="v2t-biota-alert-head">Unruly: needs ${status.needed - status.received} more sedative biota</span>${missing ? `<span class="v2t-biota-alert-text">Missing ${esc(missing)}</span>` : ""}<span class="v2t-biota-alert-note">${esc(BIOTA_EXPLAINER)}</span>${biotaFixButtonHtml(fix)}${biotaWhereHtml(steps, fix)}</div>`;
};

/** Under an upgrade into Unruly: what biota is, the fix as the primary button, and where biota is. */
export const upgradeBiotaFixHtml = (steps: readonly BiotaStep[]): string => {
  const fix = biotaFix(steps);
  return `<span class="v2t-biota-alert-note">${esc(BIOTA_EXPLAINER)}</span>${biotaFixButtonHtml(fix)}${biotaWhereHtml(steps, fix)}`;
};
