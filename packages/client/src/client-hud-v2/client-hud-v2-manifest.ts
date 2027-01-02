// Manifest tree for the new HUD: lanes (Economy, Manpower, War, Aether) across
// tiers, laid out like a Civ tech tree. Each card shows its state in the name
// bar and icons for what it unlocks; lanes fold into one summary row.
// Commission goes through the same chooseTech flow as the legacy panel.

import { abilityIconHtml } from "../client-ability-icons/client-ability-icons.js";
import { structureArtIconHtml } from "../client-build-menu-icons/client-build-menu-icons.js";
import { crystalAbilityNameForKey, relatedCrystalAbilitiesForTech } from "../client-crystal-ability-info/client-crystal-ability-info.js";
import { MONUMENT_COMPONENT_KEYS, STRUCTURE_DISPLAY_NAMES } from "../client-map-display.js";
import { relatedStrategicResourcesForTech } from "../client-resource-discovery-info.js";
import { resourceIconHtml } from "../client-resource-icons/client-resource-icons.js";
import { relatedStructureTypesForTech } from "../client-tech-detail-ui/client-tech-structure-unlocks.js";
import type { TechInfo } from "../client-types.js";
import type { ManifestSlotNeed } from "../client-manifest-detail/client-manifest-slot-needs.js";
import { unseenResourceLines } from "../client-manifest-detail/client-manifest-unseen-resources.js";
import { manifestGoldCost, NATURAL_WONDER_LABELS, pricedManifestCountForPrice, researchedCountAfter, type SlotResource } from "@border-empires/shared";
import { sweepPointerHtml } from "./client-hud-v2-sweep-pointer.js";
import { abilityGainLine, revealWhere, SWEEP_WHERE, structureBuildWhere, structureGainLine } from "./client-hud-v2-manifest-where.js";
import { RECOMMENDED_FIRST_MANIFEST_ID } from "../client-tutorial-guide/tutorial-guide-first-manifest.js";
import { coinReadyClock } from "./client-hud-v2-coin-clock.js";
import { coinShortText } from "./client-hud-v2-next-step.js";
import { MANUFACTORY_POINTER_LABEL, manufactoryPointerAttrs } from "./client-hud-v2-manufactory-pointer.js";

export type ManifestNodeState = "owned" | "available" | "locked";

export type ManifestLaneLayout = {
  branch: string;
  name: string;
  y: number;
  height: number;
  closed: boolean;
  owned: number;
  available: number;
  total: number;
  pips: ManifestNodeState[];
};

export type ManifestLayout = {
  lanes: ManifestLaneLayout[];
  nodes: Map<string, { x: number; y: number }>;
  segments: Array<{ x: number; y: number; w: number; h: number; tone: "owned" | "path" | "locked" }>;
  tiers: number;
  width: number;
  height: number;
};

export const MANIFEST_CARD_W = 240;
const CARD_H = 36;
const COL_GAP = 16;
const LEFT = 120;
const ROW = 42;
const TOP = 34;
const BAND_PAD = 8;
const CLOSED_H = 34;
const MAX_CARD_ICONS = 2;

const LANES: ReadonlyArray<[string, string]> = [["economy", "Economy"], ["manpower", "Manpower"], ["war", "War"], ["aether", "Aether"]];
const ROMAN = ["I", "II", "III", "IV", "V", "VI", "VII"];
const CATEGORY_TAG: Record<NonNullable<TechInfo["manifestCategory"]>, string> = {
  AFC_MODULE: "MOD",
  CREW_OFFICE_CONSIGNMENT: "CREW",
  CHARTER_WARRANT: "CHTR",
  DOSSIER: "DOSS"
};
const CATEGORY_NAME: Record<NonNullable<TechInfo["manifestCategory"]>, string> = {
  AFC_MODULE: "AFC Module",
  CREW_OFFICE_CONSIGNMENT: "Crew / Office",
  CHARTER_WARRANT: "Charter",
  DOSSIER: "Dossier"
};

export const romanTier = (tier: number): string => ROMAN[tier - 1] ?? String(tier);

const esc = (text: string): string =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/**
 * Available means you may commission it now, whether or not you can pay: the server's `canResearch` is
 * "a current choice AND affordable", so it can't decide this on its own (every unaffordable Manifest showed
 * Locked). Like the legacy panel, a current tech choice is available; with no choice list yet, prerequisites decide.
 */
export const manifestNodeState = (tech: TechInfo, owned: ReadonlySet<string>, choices?: ReadonlySet<string>): ManifestNodeState => {
  if (owned.has(tech.id)) return "owned";
  if (tech.lockedReason) return "locked";
  const prereqsMet = (tech.prereqIds ?? []).every((id) => owned.has(id));
  const isChoice = choices && choices.size > 0 ? choices.has(tech.id) : prereqsMet;
  return isChoice || tech.requirements.canResearch === true ? "available" : "locked";
};

/** Whether an available Manifest can be paid for right now (live `canResearch`, else a plain Coin check). */
export const manifestAffordable = (tech: TechInfo, gold: number): boolean =>
  typeof tech.requirements.canResearch === "boolean" ? tech.requirements.canResearch : gold >= tech.requirements.gold;

const laneOf = (tech: TechInfo): string => (LANES.some(([b]) => b === tech.branch) ? (tech.branch as string) : "other");

const colX = (tier: number): number => LEFT + (tier - 1) * (MANIFEST_CARD_W + COL_GAP);

/** Lays the tree out: one band per lane, a column per tier, children ordered under their parents. */
export const manifestLayout = (techs: readonly TechInfo[], owned: ReadonlySet<string>, closedLanes: ReadonlySet<string>, choices?: ReadonlySet<string>): ManifestLayout => {
  const byId = new Map(techs.map((t) => [t.id, t]));
  const tiers = Math.max(1, ...techs.map((t) => t.tier));
  const laneDefs = [...LANES, ...(techs.some((t) => laneOf(t) === "other") ? [["other", "Other"] as [string, string]] : [])];
  const nodes = new Map<string, { x: number; y: number }>();
  const lanes: ManifestLaneLayout[] = [];
  let y = TOP;
  for (const [branch, name] of laneDefs) {
    const items = techs.filter((t) => laneOf(t) === branch);
    if (items.length === 0) continue;
    const states = [...items].sort((a, b) => a.tier - b.tier || a.name.localeCompare(b.name)).map((t) => manifestNodeState(t, owned, choices));
    const summary = {
      owned: states.filter((s) => s === "owned").length,
      available: states.filter((s) => s === "available").length,
      total: items.length,
      pips: states
    };
    const closed = closedLanes.has(branch);
    if (closed) {
      lanes.push({ branch, name, y, height: CLOSED_H, closed, ...summary });
      y += CLOSED_H + 4;
      continue;
    }
    let rows = 0;
    for (let tier = 1; tier <= tiers; tier += 1) {
      const column = items.filter((t) => t.tier === tier);
      const parentY = (t: TechInfo): number => {
        const ys = (t.prereqIds ?? []).map((id) => nodes.get(id)?.y).filter((v): v is number => v !== undefined);
        return ys.length > 0 ? ys.reduce((a, b) => a + b, 0) / ys.length : 0;
      };
      const sameTierParent = (t: TechInfo): string | undefined => (t.prereqIds ?? []).find((id) => byId.get(id)?.tier === tier);
      const ordered = column.filter((t) => !sameTierParent(t)).sort((a, b) => parentY(a) - parentY(b) || a.name.localeCompare(b.name));
      for (const child of column.filter((t) => sameTierParent(t))) {
        const at = ordered.findIndex((t) => t.id === sameTierParent(child));
        ordered.splice(at < 0 ? ordered.length : at + 1, 0, child);
      }
      ordered.forEach((t, i) => nodes.set(t.id, { x: colX(tier), y: y + BAND_PAD + i * ROW }));
      rows = Math.max(rows, ordered.length);
    }
    const height = rows * ROW + BAND_PAD * 2 - 6;
    lanes.push({ branch, name, y, height, closed, ...summary });
    y += height + 4;
  }
  const segments: ManifestLayout["segments"] = [];
  const line = (x: number, yy: number, w: number, h: number, tone: "owned" | "path" | "locked"): void => {
    segments.push({ x: Math.round(x), y: Math.round(yy), w: Math.max(2, Math.round(w)), h: Math.max(2, Math.round(h)), tone });
  };
  for (const tech of techs) {
    const b = nodes.get(tech.id);
    if (!b) continue;
    for (const parentId of tech.prereqIds ?? []) {
      const a = nodes.get(parentId);
      const parent = byId.get(parentId);
      if (!a || !parent) continue;
      const tone = owned.has(parentId) && owned.has(tech.id) ? "owned" : owned.has(parentId) ? "path" : "locked";
      const ay = a.y + CARD_H / 2;
      const by = b.y + CARD_H / 2;
      if (parent.tier === tech.tier) {
        const x = a.x + MANIFEST_CARD_W + 8;
        line(a.x + MANIFEST_CARD_W, ay, 8, 2, tone);
        line(x, Math.min(ay, by), 2, Math.abs(by - ay) + 2, tone);
        line(b.x + MANIFEST_CARD_W, by, 8, 2, tone);
        continue;
      }
      const mx = b.x - 12;
      line(a.x + MANIFEST_CARD_W, ay, mx - (a.x + MANIFEST_CARD_W), 2, tone);
      line(mx, Math.min(ay, by), 2, Math.abs(by - ay) + 2, tone);
      line(mx, by, b.x - mx, 2, tone);
    }
  }
  return { lanes, nodes, segments, tiers, width: colX(tiers) + MANIFEST_CARD_W + 4, height: y + 8 };
};

/** `infoKey` opens the structure or ability info card when the chip is pressed. */
type Unlock = { icon: string; label: string; kind: "structure" | "ability" | "resource"; infoKey?: string; revealResource?: string; gain?: string };

export const manifestUnlocks = (tech: TechInfo): Unlock[] => {
  const out: Unlock[] = [];
  for (const type of relatedStructureTypesForTech(tech)) {
    if (MONUMENT_COMPONENT_KEYS.has(type)) continue;
    out.push({ kind: "structure", infoKey: type, label: STRUCTURE_DISPLAY_NAMES[type] ?? type, icon: structureArtIconHtml(type, "v2m-ico-img") ?? `<span class="v2m-ico-txt">${esc((STRUCTURE_DISPLAY_NAMES[type] ?? type).slice(0, 2))}</span>` });
  }
  for (const key of relatedCrystalAbilitiesForTech(tech)) out.push({ kind: "ability", infoKey: key, gain: abilityGainLine(key), label: crystalAbilityNameForKey(key), icon: abilityIconHtml(key, "v2m-ico-img") });
  for (const resource of relatedStrategicResourcesForTech(tech)) {
    out.push({ kind: "resource", label: `Reveal ${resource.charAt(0)}${resource.slice(1).toLowerCase()}`, icon: resourceIconHtml(resource), revealResource: resource });
  }
  return out;
};

/** A Manifest that only raises the flag limit unlocks no building, and its card said nothing at all: two players bought it blind (six-player playtest 2027-01-01, pt-warlord and pt-predator). */
const flagGainLine = (tech: Pick<TechInfo, "effects">): string | undefined => {
  const flags = tech.effects?.musterMaxTilesAdd;
  return typeof flags === "number" && flags > 0 ? `+${flags} flag${flags === 1 ? "" : "s"}: one more army in the field at the same time` : undefined;
};

const shortName = (name: string): string => name.replace(/ (Module|Consignment|Dossier)$/, "");

export type ManifestInput = {
  techs: readonly TechInfo[];
  owned: ReadonlySet<string>;
  selectedId: string;
  closedLanes: ReadonlySet<string>;
  gold: number;
  /** The server's current tech choices (state.techChoices). */
  choices: ReadonlySet<string>;
  /** Highest AFC upgrade tier the owned Manifests open. */
  afcTier: number;
  /** The Manifest sent to the server and not yet confirmed, if any; `owned` already counts it unless it is in doubt (see ownedWithPending). */
  pendingId?: string;
  /** Net coin per minute; when set, an unaffordable Manifest says when coin covers it (in coin per day). */
  netPerMinute?: number;
  /** A town a Manufactory can go up on now (manufactoryPointer): short of coin, the detail points there. */
  manufactory?: { x: number; y: number } | undefined;
  /** Your Aether Tower, once Survey Sweep is yours (sweepTower): its Manifest leads there. */
  sweepTower?: { x: number; y: number } | undefined;
  /** Slots its buildings need that you can't spare (clientManifestSlotNeeds); greys those chips and says why. */
  slotNeedsFor?: (tech: TechInfo) => readonly ManifestSlotNeed[];
  /** Resources with no sign on the player's map (unseenResources): said before they pay for a Manifest that needs one. */
  unseen?: ReadonlySet<SlotResource>;
};

/**
 * Owned Manifests plus the one on its way, so a tap shows as commissioned at once: a busy server can take seconds to
 * answer. A refusal (or the pending timeout) drops the pending id, and the Manifest goes back to available.
 */
export const ownedWithPending = (techIds: readonly string[], pendingId: string): Set<string> => new Set(pendingId ? [...techIds, pendingId] : techIds);

/** The current price: every Manifest costs the same at any moment. */
export const nextManifestCost = (techs: readonly TechInfo[], owned: ReadonlySet<string>): number | undefined =>
  techs.find((t) => !owned.has(t.id))?.requirements.gold;

/** That price, while at least one Manifest can be commissioned (not all locked). */
export const commissionableManifestCost = (techs: readonly TechInfo[], owned: ReadonlySet<string>, choices?: ReadonlySet<string>): number | undefined =>
  techs.some((t) => manifestNodeState(t, owned, choices) === "available") ? nextManifestCost(techs, owned) : undefined;

/**
 * What every remaining Manifest will cost once this one is commissioned: each
 * commission raises the shared price (manifestGoldCost, the same function the
 * server charges with, less the House's Calculating Engine discount), so
 * players see 40 → 70 coming. One that brings the Ambaric Transformer along raises it two steps.
 * `pricedCount` is how many the price now counts: fewer than are held when a waystation gave one.
 */
export const manifestCostAfterCommission = (owned: ReadonlySet<string>, techId: string, discountFraction = 0, pricedCount = owned.size): number =>
  manifestGoldCost(pricedCount + researchedCountAfter(owned, techId) - owned.size, discountFraction);

/** How many Manifests the catalog's current price counts. */
const pricedCountOf = (tech: Pick<TechInfo, "requirements">): number => pricedManifestCountForPrice(tech.requirements.goldBeforeDiscount ?? tech.requirements.gold);

/** "70 − 10% Calculating Engine": why a Manifest costs less than the shared price, or undefined at full price. */
export const manifestDiscountNote = (tech: Pick<TechInfo, "requirements">): string | undefined => {
  const { goldBeforeDiscount: base, goldDiscountFraction: fraction } = tech.requirements;
  if (typeof base !== "number" || typeof fraction !== "number" || fraction <= 0) return undefined;
  const source = NATURAL_WONDER_LABELS.CALCULATING_ENGINE.name.replace(/^the /, "");
  return `${base.toLocaleString("en-US")} − ${Math.round(fraction * 100)}% ${source}`;
};

export const manifestHeadRightHtml = (input: Pick<ManifestInput, "techs" | "owned" | "pendingId"> & Partial<Pick<ManifestInput, "gold" | "netPerMinute">>, nowMs = Date.now()): string => {
  const next = input.techs.find((t) => !input.owned.has(t.id));
  const raised = input.pendingId !== undefined && input.owned.has(input.pendingId);
  // The catalog still holds the old price until the server confirms, so work out the raised one here.
  const cost = next && raised ? manifestCostAfterCommission(new Set([...input.owned].filter((id) => id !== input.pendingId)), input.pendingId ?? "", next.requirements.goldDiscountFraction ?? 0, pricedCountOf(next)) : nextManifestCost(input.techs, input.owned);
  const note = next && !raised ? manifestDiscountNote(next) : undefined;
  const count = input.techs.filter((t) => input.owned.has(t.id)).length;
  // When the coin is there: it stood in the Chronicle, and on a Manifest only once tapped (six-player playtest 2026-12-31, pt-techtree).
  const ready = cost !== undefined && input.gold !== undefined && input.netPerMinute !== undefined ? coinReadyClock(input.gold, cost, input.netPerMinute, nowMs) : undefined;
  return `<span class="v2s-meta">${cost !== undefined ? `Next <b>${cost.toLocaleString("en-US")} Coin</b>${note ? ` (${esc(note)})` : ""}${ready ? ` ${esc(ready)}` : ""} · ` : ""}${count} / ${input.techs.length}</span>`;
};

const nodeHtml = (tech: TechInfo, pos: { x: number; y: number }, input: ManifestInput): string => {
  const state = manifestNodeState(tech, input.owned, input.choices);
  const unlocks = manifestUnlocks(tech);
  // Two icons at most, so the name keeps room to be read; the detail bar lists every unlock.
  const icons = unlocks.slice(0, MAX_CARD_ICONS).map((u) => `<span class="v2m-ico v2m-ico-${u.kind}" title="${esc(u.label)}">${u.icon}</span>`).join("");
  const more = unlocks.length > MAX_CARD_ICONS ? `<span class="v2m-ico v2m-ico-more">+${unlocks.length - MAX_CARD_ICONS}</span>` : "";
  const selected = tech.id === input.selectedId ? " v2m-node-sel" : "";
  const tag = tech.manifestCategory ? CATEGORY_TAG[tech.manifestCategory] : "";
  const stateLabel = state === "owned" ? "commissioned" : state;
  return `<button type="button" class="v2m-node v2m-node-${state}${selected}" style="left:${pos.x}px;top:${pos.y}px" data-v2-manifest-select="${esc(tech.id)}" aria-pressed="${tech.id === input.selectedId}" aria-label="${esc(tech.name)}, ${stateLabel}" title="${esc(tech.name)}">
    <span class="v2m-tag">${tag}</span><span class="v2m-name">${esc(shortName(tech.name))}</span><span class="v2m-icos">${icons}${more}${state === "owned" ? '<span class="v2m-check">✓</span>' : ""}</span>
  </button>`;
};

/**
 * A state pip for the legend and closed-lane summaries. Each state has its own
 * shape, not just its own colour (green vs brown read alike to a deuteranope,
 * playtest 2026-11-12): commissioned is filled with a tick, available is a
 * hollow outline, locked is hatched.
 */
export const manifestPipHtml = (state: "owned" | "available" | "locked"): string =>
  `<i class="v2m-pip-${state}" aria-hidden="true">${state === "owned" ? "✓" : ""}</i>`;

const laneHtml = (lane: ManifestLaneLayout, width: number): string => {
  const band = `<div class="v2m-band${lane.closed ? " v2m-band-closed" : ""}" style="top:${lane.y}px;height:${lane.height}px;width:${width}px" aria-hidden="true"></div>`;
  const toggle = `<button type="button" class="v2m-lane" style="top:${lane.y + 5}px" data-v2-manifest-lane="${esc(lane.branch)}" aria-expanded="${!lane.closed}"><span class="v2m-chev">${lane.closed ? "▸" : "▾"}</span>${esc(lane.name)}</button>`;
  const summary = lane.closed
    ? `<div class="v2m-lane-sum" style="top:${lane.y + 5}px"><span><b class="v2m-own">${lane.owned}</b> / ${lane.total} commissioned</span><span><b class="v2m-avail">${lane.available}</b> available</span><span class="v2m-pips">${lane.pips.map(manifestPipHtml).join("")}</span></div>`
    : "";
  return band + toggle + summary;
};

export const manifestTreeHtml = (input: ManifestInput): string => {
  if (input.techs.length === 0) return `<div class="v2s-empty">Loading Manifests…</div>`;
  const layout = manifestLayout(input.techs, input.owned, input.closedLanes, input.choices);
  const tierHeads = Array.from({ length: layout.tiers }, (_, i) => {
    const tier = i + 1;
    const count = input.techs.filter((t) => t.tier === tier).length;
    const afc = tier <= input.afcTier ? `AFC ${romanTier(tier)} ✓` : `Opens AFC ${romanTier(tier)}`;
    return `<div class="v2m-tier" style="left:${colX(tier)}px;width:${MANIFEST_CARD_W}px"><span class="v2m-tier-n">${romanTier(tier)}</span><span class="v2m-tier-afc${tier <= input.afcTier ? " v2m-tier-open" : ""}">${afc} · ${count}</span></div>`;
  }).join("");
  const lanes = layout.lanes.map((l) => laneHtml(l, layout.width)).join("");
  const segs = layout.segments.map((s) => `<i class="v2m-seg v2m-seg-${s.tone}" style="left:${s.x}px;top:${s.y}px;width:${s.w}px;height:${s.h}px"></i>`).join("");
  const nodes = input.techs.flatMap((t) => {
    const pos = layout.nodes.get(t.id);
    return pos ? [nodeHtml(t, pos, input)] : [];
  }).join("");
  return `<div class="v2m-tree" style="width:${layout.width}px;height:${layout.height}px">${tierHeads}${lanes}${segs}${nodes}</div>`;
};

/** "Need 30 more · +24.0/day · about Sun 06:00" under a Manifest the player can't pay for yet: the next step instead of a greyed button. */
const manifestCoinShortHtml = (input: ManifestInput, cost: number): string => {
  if (input.netPerMinute === undefined) return "";
  const text = coinShortText(input.gold, cost, input.netPerMinute);
  if (!text) return "";
  // A Manufactory pays coin at once: point at the town that can take one (owner 2026-11-30).
  const pointer = input.manufactory ? `<button type="button" class="v2m-req v2m-manufactory"${manufactoryPointerAttrs(input.manufactory)}>${MANUFACTORY_POINTER_LABEL} →</button>` : "";
  return `<span class="v2m-req v2m-coin-short">${esc(text)}</span>${pointer}`;
};

/** `selectedId` once the card is closed: none shows until an item is tapped. On a phone it left four rows of the tree in view, with no way to close it (six-player playtests, pt-techtree, three times by 2027-01-01). */
export const MANIFEST_CARD_CLOSED = "-";

export const manifestDetailHtml = (input: ManifestInput): string => {
  if (input.selectedId === MANIFEST_CARD_CLOSED) return "";
  const open = input.techs.filter((t) => manifestNodeState(t, input.owned, input.choices) === "available");
  // The guide's pick first: with 10 coin, its big Commission button stood on another Manifest (fast playtest run 3, pt-oldphone).
  const tech = input.techs.find((t) => t.id === input.selectedId) ?? open.find((t) => t.id === RECOMMENDED_FIRST_MANIFEST_ID) ?? open[0];
  if (!tech) return "";
  const state = manifestNodeState(tech, input.owned, input.choices);
  const lane = LANES.find(([b]) => b === tech.branch)?.[1] ?? "Other";
  const meta = `${tech.manifestCategory ? CATEGORY_NAME[tech.manifestCategory] : "Manifest"} · ${lane} · Tier ${romanTier(tech.tier)}`;
  const unlocks = manifestUnlocks(tech);
  const slotNeeds = state === "owned" ? [] : input.slotNeedsFor?.(tech) ?? [];
  const chips = unlocks.map((u) => {
    const inner = `<span class="v2m-ico v2m-ico-${u.kind}">${u.icon}</span>${esc(u.label)}`;
    // Only once it marks anything: before that the tap left the tree for a map that showed nothing new (fast playtest run 6, pt-techtree).
    if (u.kind === "resource" && state === "owned") return `<button type="button" class="v2m-chip v2m-chip-info" data-v2-manifest-lens="resources" title="Open the Resources lens">${inner}</button>`;
    const need = u.kind === "structure" ? slotNeeds.find((n) => n.structure === u.infoKey) : undefined;
    return u.infoKey
      ? `<button type="button" class="v2m-chip v2m-chip-info${need ? " v2m-chip-unmet" : ""}" data-v2-info-${u.kind}="${esc(u.infoKey)}" title="${esc(need ? need.text : `About ${u.label}`)}">${inner}</button>`
      : `<span class="v2m-chip">${inner}</span>`;
  }).join("");
  const where = unlocks.flatMap((u) => (u.kind === "structure" && u.infoKey ? [structureBuildWhere(u.infoKey)] : u.kind === "resource" && u.revealResource ? [revealWhere(u.revealResource)] : u.infoKey === "survey_sweep" ? [SWEEP_WHERE] : []))
    .filter((line): line is string => Boolean(line))
    .map((line) => `<span class="v2m-where">${esc(line)}</span>`).join("");
  const gains = [...unlocks.map((u) => (u.kind === "structure" && u.infoKey ? structureGainLine(u.infoKey) : u.gain)), flagGainLine(tech)]
    .filter((line): line is string => Boolean(line))
    .map((line) => `<span class="v2m-gain">${esc(line)}</span>`).join("");
  const needs = slotNeeds.map((n) => `<span class="v2m-req v2m-req-missing v2m-slot-need">${esc(n.text)}</span>`).join("");
  const unseen = (state === "owned" || !input.unseen ? [] : unseenResourceLines(tech, slotNeeds, input.unseen))
    .map((line) => `<span class="v2m-req v2m-req-missing v2m-unseen">${esc(line)}</span>`).join("");
  const byId = new Map(input.techs.map((t) => [t.id, t]));
  const prereqs = tech.prereqIds ?? [];
  const missing = prereqs.some((id) => !input.owned.has(id));
  const req = tech.lockedReason
    ? esc(tech.lockedReason)
    : prereqs.length > 0
      ? `Requires ${prereqs.map((id) => `${esc(shortName(byId.get(id)?.name ?? id))}${input.owned.has(id) ? " ✓" : ""}`).join(" · ")}`
      : "No requirements";
  const cost = tech.requirements.gold;
  const discountNote = manifestDiscountNote(tech);
  const affordable = manifestAffordable(tech, input.gold);
  const button = state === "owned" && input.sweepTower && unlocks.some((u) => u.infoKey === "survey_sweep")
    ? sweepPointerHtml(input.sweepTower)
    : state === "owned"
    ? `<button type="button" class="v2s-btn" disabled>Commissioned</button>`
    : input.pendingId === tech.id
      ? `<button type="button" class="v2s-btn v2s-btn-primary" disabled aria-busy="true">Commissioning…</button>`
      : input.pendingId && (state === "available" || (!missing && !tech.lockedReason))
      ? `<button type="button" class="v2s-btn" disabled aria-busy="true">Confirming last order…</button>`
      : state === "available"
        ? `<button type="button" class="v2s-btn v2s-btn-primary" data-v2-manifest-commission="${esc(tech.id)}"${affordable ? "" : " disabled"} title="${affordable ? "" : `Need ${cost.toLocaleString("en-US")} Coin`}">Commission · ${cost.toLocaleString("en-US")} Coin</button>`
        : `<button type="button" class="v2s-btn" disabled>Locked</button>`;
  const reqLine = `<span class="v2m-req${missing || tech.lockedReason ? " v2m-req-missing" : ""}">${req}</span>`;
  // The current price is out of date while another commission is on its way.
  const priced = state === "available" && !input.pendingId;
  // Locked: what's missing comes first. Below the chips it scrolled out of the phone's short card.
  return `<div class="v2m-detail-name" data-v2m-shown="${esc(tech.id)}"><span class="v2m-detail-title">${esc(tech.name)}</span><span class="v2m-detail-meta">${meta}</span><button type="button" class="v2m-detail-close" data-v2-manifest-close aria-label="Close">×</button></div>
    <div class="v2m-detail-mid">${state === "locked" ? reqLine : ""}<div class="v2m-chips">${chips}</div>${unseen}${needs}${gains}${where}${state === "locked" ? "" : reqLine}${priced && discountNote ? `<span class="v2m-req v2m-next-cost">Price ${cost.toLocaleString("en-US")} Coin (${esc(discountNote)})</span>` : ""}${priced ? manifestCoinShortHtml(input, cost) : ""}${priced ? `<span class="v2m-req v2m-next-cost">Next after this: ${manifestCostAfterCommission(input.owned, tech.id, tech.requirements.goldDiscountFraction ?? 0, pricedCountOf(tech)).toLocaleString("en-US")} Coin</span>` : ""}</div>
    ${button}`;
};

/** Straight to a branch: on a phone the tree shows two or three rows, and War sits off screen (six-player playtest 2026-12-31, pt-warlord). */
export const MANIFEST_JUMP_HTML = `<nav class="v2m-jump" aria-label="Go to a branch">${LANES.map(([branch, label]) => `<button type="button" class="v2m-jump-btn" data-v2-manifest-jump="${branch}">${label}</button>`).join("")}</nav>`;

export const MANIFEST_LEGEND_HTML = `<div class="v2m-legend"><span>${manifestPipHtml("owned")}Commissioned</span><span>${manifestPipHtml("available")}Available</span><span>${manifestPipHtml("locked")}Locked</span></div>`;
