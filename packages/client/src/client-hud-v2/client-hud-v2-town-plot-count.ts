// The plot pick's "how many" slider (client-hud-v2-town-plot-pick.ts): for a building a town holds many of,
// pulling it frames more of the town's open plots on the map, spreading out from the chosen one
// (townPlotPickSelection), and the bar shows what that many cost together before anything is built.
import type { BuildableStructureType } from "@border-empires/shared";
import { setTownPlotPlacement, townPlotPickSelection, townPlotPlacement, type TownPlotPlacement } from "../client-town-plot-placement/client-town-plot-placement.js";
import { structureTypeForTileAction } from "../client-tile-action-support/client-tile-action-support.js";
import type { TileActionDef } from "../client-types.js";
import type { HudV2Deps } from "./client-hud-v2-context.js";
import { plotBuildEffectText } from "./client-hud-v2-town-plot-effect.js";
import { plotBuildLimit, plotBuildsCost, repeatablePlotBuilding, type PlotBuildLimit } from "./client-hud-v2-town-plot-fill.js";

const fmt = (value: number): string => Math.round(value).toLocaleString("en-US");

// The limit reads every known tile (the owned count sets each copy's price), and the slider asks for it on every
// input event, so the last answer is kept until something it reads changes.
// Keyed on everything plotBuildLimit reads: tiles (revision), coin, manpower, the queue, slots, techs and domains
// (the waivers).
let limitMemo: { key: string; slots: unknown; catalog: unknown; limit: PlotBuildLimit } | undefined;

const pickLimit = (state: HudV2Deps["state"], type: BuildableStructureType, plots: number): PlotBuildLimit => {
  const key = [
    type, plots, state.gold, state.manpower, state.tilesRevision, state.tiles.size, state.me,
    state.developmentQueue.map((entry) => `${entry.kind}:${entry.tileKey}`).join(","), state.techIds.join(","), state.domainIds.join(",")
  ].join("|");
  if (limitMemo?.key === key && limitMemo.slots === state.resourceSlots && limitMemo.catalog === state.domainCatalog) return limitMemo.limit;
  const limit = plotBuildLimit(state, type, plots);
  limitMemo = { key, slots: state.resourceSlots, catalog: state.domainCatalog, limit };
  return limit;
};

/** The most the slider offers: open plots the player can pay for and feed; 1 (no slider) for a one-per-town building. */
export const pickMaxCount = (state: HudV2Deps["state"], pick: TownPlotPlacement): number => {
  const type = repeatablePlotBuilding(pick.actionId);
  return type ? Math.max(1, pickLimit(state, type, pick.candidates.length).count) : 1;
};

/**
 * "FOOD slots for 1 of 6" when free resource slots, not coin, hold the batch below the open plots it could fill,
 * so a short "Build 1" never reads as the other plots being taken. "" otherwise.
 */
export const pickLimitNote = (state: HudV2Deps["state"], pick: TownPlotPlacement): string => {
  const type = repeatablePlotBuilding(pick.actionId);
  if (!type || pick.candidates.length < 2) return "";
  const limit = pickLimit(state, type, pick.candidates.length);
  return limit.slot && limit.count < pick.candidates.length ? `${limit.slot} slots for ${limit.count} of ${pick.candidates.length}` : "";
};

/** The pick's count, kept within 1..max (spending or lost plots can shrink max under it). */
export const pickCount = (pick: TownPlotPlacement, max: number): number => Math.min(Math.max(1, pick.count ?? 1), max);

/** "4 × Manufactory · 600 manpower" (coin only when the building costs any). */
export const pickTotalText = (count: number, name: string, total: { gold: number; manpower: number }): string =>
  [`${count} × ${name}`, ...(total.manpower > 0 ? [`${fmt(total.manpower)} manpower`] : []), ...(total.gold > 0 ? [`${fmt(total.gold)} coin`] : [])].join(" · ");

/** After the first one it says "another": the bar looked unchanged and two players nearly paid twice (fast playtest run 15). */
export const pickConfirmLabel = (count: number, placed = 0): string => (count > 1 ? `Build ${count}${placed > 0 ? " more" : ""}` : placed > 0 ? "Build another" : "Build here");

/** The bar's hint. Names plots by what the player sees (their frames), never by world coordinates. `note`: pickLimitNote. */
export const pickHintText = (pick: TownPlotPlacement, count: number, note = ""): string => {
  if (pick.missed) return "Tap a glowing plot to build there";
  const placed = pick.placed ?? 0;
  const others = pick.candidates.length - 1;
  const where = count > 1
    ? `${count} framed plots · tap a glowing plot to start from there`
    : others > 0 ? `Builds on the framed plot · tap another glowing plot to move it (${others} more open)` : "Builds on the framed plot, the only open one";
  const hint = note ? `${where} · ${note}` : where;
  return placed > 0 ? `✓ ${placed} queued · ${hint}` : hint;
};

const totalFor = (state: HudV2Deps["state"], pick: TownPlotPlacement, count: number): { gold: number; manpower: number } => {
  const type = repeatablePlotBuilding(pick.actionId) as BuildableStructureType;
  return plotBuildsCost(state, type, count);
};

/** What the pick's builds add to the town (plotBuildEffectText), "" when that is not a plain figure. */
export const pickEffectText = (state: HudV2Deps["state"], pick: TownPlotPlacement, count: number): string => {
  const town = state.tiles.get(pick.townKey);
  const type = structureTypeForTileAction(pick.actionId as TileActionDef["id"]);
  return town && type ? plotBuildEffectText({ ...state, ordered: pick.ordered }, town, type, count, townPlotPickSelection({ ...pick, count })) : "";
};

const esc = (text: string): string =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** The slider row, or "" when there is nothing to choose (max under 2). */
export const pickCountHtml = (state: HudV2Deps["state"], pick: TownPlotPlacement, name: string, max: number): string => {
  if (max < 2) return "";
  const count = pickCount(pick, max);
  const total = pickTotalText(count, name, totalFor(state, pick, count));
  // The building's name rides on the slider, so a drag re-states the total without reading other labels.
  return `<div class="v2t-pick-count"><input type="range" class="v2t-pick-slider" min="1" max="${max}" step="1" value="${count}" data-v2-plot-count data-v2-plot-name="${esc(name)}" aria-label="How many to build"><span class="v2t-pick-total">${esc(total)}</span></div>`;
};

let latestDeps: HudV2Deps | undefined;

/**
 * One document-level listener (installed on the first pick): a drag updates the pick's count -- which reframes
 * the plots in both renderers -- and the total, hint and Build label in place. The bar is not redrawn, so the
 * slider under the player's finger is never replaced mid-drag.
 */
export const installTownPlotCountBinding = (deps: HudV2Deps): void => {
  latestDeps = deps;
  if (typeof document === "undefined") return;
  const doc = document as Document & { __townPlotCountBound?: boolean };
  if (doc.__townPlotCountBound) return;
  doc.__townPlotCountBound = true;
  document.addEventListener("input", (event) => {
    const slider = event.target as HTMLInputElement | null;
    const pick = townPlotPlacement();
    if (!slider?.matches?.("[data-v2-plot-count]") || !pick || !latestDeps) return;
    const max = pickMaxCount(latestDeps.state, pick);
    const count = Math.min(Math.max(1, Math.round(Number(slider.value) || 1)), max);
    // Spending since the bar was drawn can lower the most: keep the handle where the count really is.
    if (Number(slider.max) !== max) slider.max = String(max);
    if (Number(slider.value) !== count) slider.value = String(count);
    setTownPlotPlacement({ ...pick, count, missed: false });
    const bar = slider.closest(".v2t-pick-bar");
    const name = slider.dataset.v2PlotName ?? "";
    const total = bar?.querySelector(".v2t-pick-total");
    if (total) total.textContent = pickTotalText(count, name, totalFor(latestDeps.state, pick, count));
    const effect = bar?.querySelector(".v2t-pick-effect");
    if (effect) effect.textContent = pickEffectText(latestDeps.state, pick, count);
    const confirm = bar?.querySelector("[data-v2-plot-pick=\"confirm\"]");
    if (confirm) confirm.textContent = pickConfirmLabel(count);
    const hint = bar?.querySelector(".v2t-pick-hint");
    if (hint) {
      hint.textContent = pickHintText({ ...pick, missed: false }, count, pickLimitNote(latestDeps.state, pick));
      hint.classList.remove("v2t-warn");
    }
  });
};
