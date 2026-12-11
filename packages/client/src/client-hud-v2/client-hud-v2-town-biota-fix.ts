// What luxury biota is worth to one town, in numbers, and the one thing to do
// about a shortfall, as a primary button. "Manpower and Coin 0% of the way
// from a Town's to a City's" told a playtester nothing (2026-12-11): the town
// screen now says how much manpower cap and Coin a day the town is missing,
// and leads with Build Vivarium / Research … / Go to biota instead of burying
// the fix in the Town bonuses list.

import { TECH_REQUIREMENTS_BY_STRUCTURE, biotaAdjustedTownManpower, biotaBlend, biotaShareMet, terrainAdjustedTownManpower, type PopulationTier, type TownTerrainProfileId } from "@border-empires/shared";
import { townPopulationMultiplier } from "@border-empires/game-domain";
import { displayTownPopulationTierLabel } from "../client-town-growth/client-town-growth.js";
import type { BiotaStep } from "./client-hud-v2-town-biota-steps.js";

type BiotaNeed = { readonly received: number; readonly needed: number };

export type BiotaTownContext = {
  tier: PopulationTier;
  profile: TownTerrainProfileId | undefined;
  coastal: boolean | undefined;
  /** The town's current biota supply; absent when it needs none. */
  supply: BiotaNeed | undefined;
  /** What the town earns now, Coin a day (biota shortfall already applied); 0 when it earns none. */
  coinPerDay: number;
};

/** A town's coin multiplier for its tier after its biota share (townGoldBonuses' blend). */
const coinMult = (tier: PopulationTier, supply: BiotaNeed | undefined): number =>
  biotaBlend(townPopulationMultiplier("TOWN"), townPopulationMultiplier(tier), biotaShareMet(supply));

/** Coin a day at `tier` with `supply`, scaled from what the town earns now. */
const coinAt = (ctx: BiotaTownContext, tier: PopulationTier, supply: BiotaNeed | undefined): number => {
  const now = coinMult(ctx.tier, ctx.supply);
  return now > 0 ? (ctx.coinPerDay * coinMult(tier, supply)) / now : 0;
};

export type BiotaLoss = { manpowerCap: number; coinPerDay: number };

/** What a short town is missing against its own tier's full output. */
export const biotaLoss = (ctx: BiotaTownContext): BiotaLoss => {
  const full = terrainAdjustedTownManpower(ctx.tier, ctx.profile, ctx.coastal);
  const now = biotaAdjustedTownManpower(ctx.tier, ctx.profile, ctx.coastal, ctx.supply);
  return { manpowerCap: Math.max(0, full.cap - now.cap), coinPerDay: Math.max(0, coinAt(ctx, ctx.tier, undefined) - ctx.coinPerDay) };
};

const fmt = (v: number): string => Math.round(v).toLocaleString("en-US");

/** "1,350 manpower cap and 210 Coin/day"; the Coin part is left out while the town earns none. */
export const biotaLossText = (loss: BiotaLoss): string =>
  Math.round(loss.coinPerDay) > 0 ? `${fmt(loss.manpowerCap)} manpower cap and ${fmt(loss.coinPerDay)} Coin/day` : `${fmt(loss.manpowerCap)} manpower cap`;

/**
 * The upgrade warning with what the upgrade would actually give while short:
 * "Will be Unruly: 0 of 3 luxury biota. As a Great City it gives +1,200 manpower cap (not +3,000) and 400 Coin/day (not 900)".
 */
export const upgradeBiotaWarning = (ctx: BiotaTownContext, target: PopulationTier, shortfall: BiotaNeed): string => {
  const full = terrainAdjustedTownManpower(target, ctx.profile, ctx.coastal).cap;
  const short = biotaAdjustedTownManpower(target, ctx.profile, ctx.coastal, shortfall).cap;
  const coinFull = coinAt(ctx, target, undefined);
  const coinShort = coinAt(ctx, target, shortfall);
  const coin = Math.round(coinFull) > 0 ? ` and ${fmt(coinShort)} Coin/day (not ${fmt(coinFull)})` : "";
  return `Will be Unruly: ${shortfall.received} of ${shortfall.needed} luxury biota. As a ${displayTownPopulationTierLabel(target)} it gives +${fmt(short)} manpower cap (not +${fmt(full)})${coin} until supplied`;
};

const esc = (text: string): string =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export type BiotaFix = { label: string; attrs: string };

/**
 * The first step that one tap can act on, in the steps' own priority order: build or research the Vivarium,
 * research the charter, or go to a biota site. Notes (slots taken by older towns, "no biota seen") have none.
 */
export const biotaFix = (steps: readonly BiotaStep[]): BiotaFix | undefined => {
  for (const step of steps) {
    const goto = (label: string, x: number, y: number): BiotaFix => ({ label: `${label} (${x}, ${y})`, attrs: `data-v2-town-goto="${x},${y}"` });
    switch (step.kind) {
      case "vivarium":
        return step.researched
          ? { label: "Build Vivarium", attrs: `data-v2-biota-build="build_vivarium"` }
          : { label: "Research Census Office", attrs: `data-view-tech="${esc(TECH_REQUIREMENTS_BY_STRUCTURE.VIVARIUM!)}"` };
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

/** An unruly town's headline: what it is missing, and the fix as the screen's primary button. */
export const biotaAlertHtml = (missing: string, steps: readonly BiotaStep[]): string =>
  `<div class="v2t-biota-alert"><span class="v2t-biota-alert-text">Unruly: missing ${esc(missing)} until it has luxury biota</span>${biotaFixButtonHtml(biotaFix(steps))}</div>`;
