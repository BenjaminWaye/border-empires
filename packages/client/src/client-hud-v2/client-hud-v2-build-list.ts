import { trainJustPressed, trainingNowText } from "../client-regiments/client-regiments-training-now.js";
import { TRAIN_REGIMENT_ACTION } from "../client-regiments/client-regiments-build-action.js";
import { PENNANT } from "../client-regiments/client-regiments-roster.js";
import { autoImproveOptionHtml, isResourceImprovementAction, type AutoImproveOption } from "./client-resource-improvement-action.js";
import type { BuildPlacedOutcome } from "../client-queue-logic/client-build-placed-feedback.js";
// The build list shared by the town screen and the map's Build ▸ sidebar:
// category tabs, one row per building with its cost or why it can't be built,
// and a Place button for the picked one. Picks and tabs carry
// data-v2-build-pick / data-v2-build-category; Place is a normal tile action.

import { buildActionIconHtml } from "../client-build-menu-icons/client-build-menu-icons.js";
import {
  BUILDING_CATEGORY_LABELS,
  BUILDING_CATEGORY_ORDER,
  buildingActionCategory,
  initialBuildingCategory,
  type BuildingCategory
} from "../client-tile-menu-building-category/client-tile-menu-building-category.js";
import type { TileActionDef } from "../client-types.js";
import { buildCoinShortPointerText, manufactoryPointer, manufactoryPointerAttrs } from "./client-hud-v2-manufactory-pointer.js";
import { buildEffectsHtml, type BuildEffectContext } from "./client-hud-v2-build-effects.js";
import { slotSupplierPointerAttrs, slotSupplierPointerFor, slotSupplierManifestFor } from "./client-hud-v2-slot-supplier-pointer.js";
import { FARM_PLOT_POINTER_ACTION, farmPlotPointerAttrs, farmPlotPointerFor, farmPlotPointerTitle } from "./client-hud-v2-farm-plot-pointer.js";

export type BuildListInput = {
  buildings: readonly TileActionDef[];
  /** Shown top-right: the tile being built on. */
  focusLabel: string;
  focusHighlighted: boolean;
  selection: string | undefined;
  category: BuildingCategory | undefined;
  emptyText: string;
  /** Tile the Place button builds on when the action carries no target of its own. */
  targetKey: string;
  placeLabel: string;
  /** Panel title; "Build" when absent. */
  title?: string;
  /** Shown between the title and the tabs (the town screen's work cards); the list then gets its own Build heading, and no empty text. */
  leadHtml?: string;
  /** One card per goal, naming the building for it (client-hud-v2-build-goals.ts); above the tabs. */
  goalsHtml?: string;
  /** What the town's effect chips depend on. */
  effects?: BuildEffectContext;
  /** The map's Build ▸ sheet: adds a ✕ that shuts that bar panel (phones have no Esc, and the sheet fills the screen). */
  closePanel?: "build" | "aether";
};

const esc = (text: string): string =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const PANEL_NAME = { build: "Build", aether: "Aether", modules: "Modules", commit: "Attack commitment", reports: "Combat reports" } as const;

/** The ✕ in a sidebar sheet's head (Build ▸, Aether ▸, a tile view); the dock's click handler shuts that panel. */
export const buildPanelCloseHtml = (panel: keyof typeof PANEL_NAME): string =>
  `<button type="button" class="v2t-build-close" data-hud-v2-panel-close="${panel}" aria-label="Close ${PANEL_NAME[panel]}">✕</button>`;

/** Categories that have something to build here, in the build menu's order. */
export const buildCategories = (buildings: readonly TileActionDef[]): Array<{ category: BuildingCategory; count: number }> =>
  BUILDING_CATEGORY_ORDER.map((category) => ({ category, count: buildings.filter((b) => buildingActionCategory(b) === category).length })).filter((c) => c.count > 0);

/**
 * The tab a build list opens on: the one holding a recommended building (the tutorial guide's
 * Manufactory, an onboarding Relay Beacon), so the guide teaches players to find it in Build.
 */
export const defaultBuildCategory = (buildings: readonly TileActionDef[]): BuildingCategory | undefined => {
  const recommended = buildings.find((b) => b.recommended);
  return recommended ? buildingActionCategory(recommended) : initialBuildingCategory(buildCategories(buildings).map((c) => c.category));
};

const RECOMMENDED_BADGE = `<span class="v2t-build-rec-badge">★ Recommended</span>`;

/** A row short of a slot says its price too: "Need a free CRYSTAL slot" hid the manpower to save for (fast playtest run 15, pt-techtree). */
const disabledNote = (b: TileActionDef): string => {
  const reason = b.disabledReason ?? "Unavailable";
  return b.cost && /^Need (?:a|\d+) free [A-Z]+ slots?\b/.test(reason) ? `${reason} · ${b.cost}` : reason;
};

/**
 * One building row. A row locked by research is greyed and its requirement is a link to that research in the
 * Manifest (data-view-tech), a sibling of the row so the row stays one button (owner, First-15 round 1).
 */
const buildRowHtml = (b: TileActionDef, on: boolean, effects: BuildEffectContext | undefined): string => {
  // Chips say what it gives; a line of text only stands in for a building without any (owner, 2026-12-29).
  const chips = buildEffectsHtml(b, effects);
  const detail = b.detail && !chips ? `<span class="v2t-build-detail">${esc(b.detail)}</span>` : "";
  const locked = Boolean(b.disabled && b.techLinkId);
  const note = locked ? "" : `<span class="v2t-build-cost${b.disabled ? " v2t-warn" : ""}">${esc(b.disabled ? disabledNote(b) : b.cost ?? "")}</span>`;
  const row = `<button type="button" class="v2t-build${on ? " v2t-build-on" : ""}${b.recommended ? " v2t-build-rec" : ""}${b.disabled ? " v2t-build-off" : ""}${locked ? " v2t-build-locked" : ""}" data-v2-build-pick="${esc(b.id)}" aria-pressed="${on}">
      <span class="v2t-build-ico">${b.id === TRAIN_REGIMENT_ACTION ? PENNANT : buildActionIconHtml(b.id) ?? ""}</span>
      <span class="v2t-build-text"><span class="v2t-build-name">${esc(b.label)}${b.recommended ? RECOMMENDED_BADGE : ""}</span>${chips}${detail}${note}</span>
    </button>`;
  // Greyed for coin, with a Manufactory buildable: "Short 30 · Manufactory +10 each", tapping to that town (owner 2026-11-30).
  const short = !locked && b.disabled ? buildCoinShortPointerText(b.disabledReason) : undefined;
  const town = short ? manufactoryPointer() : undefined;
  if (short && town) return `<div class="v2t-build-item">${row}<button type="button" class="v2t-build-tech v2t-build-manufactory"${manufactoryPointerAttrs(town)}>${esc(short)} →</button></div>`;
  // Greyed for a FOOD slot, with a town that can take a Farm Plot: tapping opens it with Farm Plot picked.
  const farm = !locked && b.disabled && b.id !== FARM_PLOT_POINTER_ACTION ? farmPlotPointerFor(b.disabledReason) : undefined;
  if (farm) return `<div class="v2t-build-item">${row}<button type="button" class="v2t-build-tech v2t-build-farm"${farmPlotPointerAttrs(farm)}>${esc(farmPlotPointerTitle(farm))} →</button></div>`;
  const supplier = !locked && b.disabled ? slotSupplierPointerFor(b.disabledReason) : undefined;
  if (supplier) return `<div class="v2t-build-item">${row}<button type="button" class="v2t-build-tech v2t-build-farm"${slotSupplierPointerAttrs(supplier)}>${esc(`Build ${supplier.label}`)} →</button></div>`;
  const manifest = !locked && b.disabled ? slotSupplierManifestFor(b.disabledReason) : undefined;
  if (manifest) return `<div class="v2t-build-item">${row}<button type="button" class="v2t-build-tech" data-view-tech="${esc(manifest.techId)}" title="Open in the Manifest">${esc(manifest.label)} →</button></div>`;
  if (!locked) return row;
  const why = b.disabledReason ?? "Requires research";
  return `<div class="v2t-build-item v2t-build-item-locked">${row}<button type="button" class="v2t-build-tech" data-view-tech="${esc(b.techLinkId!)}" title="Open in the Manifest">${esc(why)} →</button></div>`;
};

export const buildListHtml = (input: BuildListInput): string => {
  const cats = buildCategories(input.buildings);
  const category = cats.some((c) => c.category === input.category) ? input.category : defaultBuildCategory(input.buildings);
  const recommendedIn = new Set(input.buildings.filter((b) => b.recommended).map(buildingActionCategory));
  const tabs = cats.map((c) => `<button type="button" role="tab" class="v2t-tab${c.category === category ? " v2t-tab-on" : ""}" aria-selected="${c.category === category}" data-v2-build-category="${c.category}">${recommendedIn.has(c.category) ? "★ " : ""}${esc(BUILDING_CATEGORY_LABELS[c.category].replace(/­/g, ""))} · ${c.count}</button>`).join("");
  // A recommended building leads its tab, marked like the tile menu's "★ Recommended".
  const inTab = input.buildings.filter((b) => buildingActionCategory(b) === category);
  // Then Regiment: below a greyed Fortify it was out of sight on a phone (six-player playtest round 18, pt-oldphone).
  const rank = (b: TileActionDef): number => (b.recommended ? 0 : b.id === TRAIN_REGIMENT_ACTION ? 1 : 2);
  const rows = [...inTab].sort((a, b) => rank(a) - rank(b)).map((b) => buildRowHtml(b, b.id === input.selection, input.effects)).join("");
  const empty = input.buildings.length === 0 && !input.leadHtml ? `<div class="v2s-empty">${esc(input.emptyText)}</div>` : "";
  const lead = input.leadHtml ? `${input.leadHtml}${input.buildings.length > 0 ? `<div class="v2t-h">Build</div>` : ""}` : "";
  return `<div class="v2t-build-head"><span class="v2t-build-title">${esc(input.title ?? "Build")}</span><span class="v2t-focus${input.focusHighlighted ? " v2t-focus-on" : ""}">${esc(input.focusLabel)}</span>${input.closePanel ? buildPanelCloseHtml(input.closePanel) : ""}</div>
    ${lead}
    ${input.goalsHtml ?? ""}
    ${tabs ? `<div class="v2t-tabs" role="tablist" aria-label="Building categories">${tabs}</div>` : ""}
    <div class="v2t-build-list" data-v2-scroll="build-list">${rows}${empty}</div>`;
};

/** The Place button's brief confirmation after a press (see buildPlacedPresses); it stays pressable for the next one. */
const PLACED_LABELS: Record<BuildPlacedOutcome | "trained", string> = { started: "✓ Placed", queued: "✓ Queued", trained: "✓ Ordered" };

/** The picked building's Place button: a box of its own, or `docked` at the foot of the build panel (the town screen). */
/** A regiment is trained, not placed; a screen with words of its own ("Train in town") keeps them. */
const placeWord = (id: TileActionDef["id"], label: string): string => (id === TRAIN_REGIMENT_ACTION && label === "Place" ? "Train" : label);

/** What trains at the home right now, above its Train button; with why no more can, once it is full. */
const trainingHtml = (homeKey: string, full: string | undefined): string => {
  const text = [trainingNowText(homeKey), full].filter(Boolean).join(" · ");
  return trainingNowText(homeKey) ? `<span class="v2t-training-now">${esc(text)}</span>` : "";
};

export const buildPlaceHtml = (input: Pick<BuildListInput, "buildings" | "selection" | "targetKey" | "placeLabel"> & {
  docked?: boolean;
  placed?: BuildPlacedOutcome | undefined;
  /** The tile's auto-improve toggle (client-resource-improvement-action.ts), shown under a resource improvement's Place. */
  autoImprove?: AutoImproveOption | undefined;
  /** The picked building can go on several of the town's plots: offer the plot pick with its slider (client-hud-v2-town-plot-pick.ts). */
  placeMany?: (actionId: TileActionDef["id"]) => boolean;
  /** What this price does to an army on the march, "" for nothing (client-march-build-short.ts). */
  marchShort?: ((cost: string | undefined) => string) | undefined;
}): string => {
  const picked = input.buildings.find((b) => b.id === input.selection);
  const homeKey = picked?.id === TRAIN_REGIMENT_ACTION ? picked.targetKey ?? input.targetKey : undefined;
  const training = homeKey ? trainingHtml(homeKey, picked?.disabled ? picked.disabledReason : undefined) : "";
  const sel = picked?.disabled ? undefined : picked;
  if (!sel) return training && `<div class="v2t-place${input.docked ? " v2t-place-docked" : ""}">${training}</div>`;
  const placed = homeKey && trainJustPressed(homeKey) ? "trained" : input.placed;
  const target = ` data-target-key="${esc(sel.targetKey ?? input.targetKey)}"${sel.originKey ? ` data-origin-key="${esc(sel.originKey)}"` : ""}`;
  const fill = input.placeMany?.(sel.id) ? `<button type="button" class="v2s-btn v2t-place-all" data-v2-place-many="${esc(sel.id)}">Place several…</button>` : "";
  const marchShort = input.marchShort?.(sel.cost) ?? "";
  const bulk = (input.autoImprove && isResourceImprovementAction(sel.id) ? autoImproveOptionHtml(input.autoImprove) : "") + fill;
  return `<div class="v2t-place${input.docked ? " v2t-place-docked" : ""}">${training}<span class="v2t-place-name">${esc(sel.label)}${sel.cost ? `<span class="v2t-place-cost">${esc(sel.cost)}</span>` : ""}${marchShort ? `<span class="v2t-place-march">${esc(marchShort)}</span>` : ""}</span><button type="button" class="v2s-btn v2s-btn-primary${placed ? " v2t-place-done" : ""}" data-hud-v2-action="${esc(sel.id)}"${target}>${esc(placed ? PLACED_LABELS[placed] : placeWord(sel.id, input.placeLabel))}</button>${bulk}</div>`;
};
