// Compact (phone) behaviour of the new HUD's map screen (Phase 1 of
// docs/hud-v2-mobile-plan.md). The layout itself is CSS on body.hud-v2-compact
// (client-hud-v2-compact*.css); this module holds what behaves differently on a
// phone: resource chips open their breakdown directly, the
// tracker folds to one summary line, and the back gesture closes the open
// screen.

import { armySize, idleArmyCount } from "./client-hud-v2-regiments-overview.js";
import { pushBackEntry, type BackHandle } from "./client-hud-v2-back.js";
import { createHudV2Sheet, type HudV2Sheet } from "./client-hud-v2-sheet.js";
import { buildSlotsHtml, formatRemaining, trackerHtml, trackerNeeds, type TrackerInput } from "./client-hud-v2-tracker.js";
import { DEV_SLOTS_HINT } from "./client-hud-v2-hints.js";
import { hudExplainAttr } from "../client-hud-explain/client-hud-explain.js";
import { foodShortageSteps, foodStepActionAttrs } from "./client-hud-v2-food-shortage.js";
import { nextStepActionAttrs } from "./client-hud-v2-next-step.js";

const esc = (text: string): string => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

// ---- Treasury: every resource with its breakdown, from one tap on the bar ----

let treasury: HudV2Sheet | undefined;
let treasuryHtml = "";

const treasuryBody = (barHtml: string): string =>
  `<div class="v2c-treasury"><h2 class="v2c-treasury-title">Treasury</h2><p class="v2c-treasury-hint">Tap a resource for its breakdown.</p><div class="v2c-treasury-rows">${barHtml}</div></div>`;

export const treasuryOpen = (): boolean => treasury !== undefined;

export const openTreasury = (layer: HTMLElement, barHtml: string): void => {
  if (treasury) return;
  treasury = createHudV2Sheet(layer, { label: "Treasury", detents: ["half", "full"], initial: "half", onClose: () => { treasury = undefined; } });
  treasury.el.classList.add("v2c-treasury-sheet");
  treasuryHtml = treasuryBody(barHtml);
  treasury.body.innerHTML = treasuryHtml;
};

/**
 * Keeps an open Treasury live with the bar (same 250 ms frame). Rows update in place, so a tap that lands while a
 * number ticks still reaches its button; only a change in which rows exist rebuilds the list.
 */
export const syncTreasury = (barHtml: string): void => {
  if (!treasury) return;
  const html = treasuryBody(barHtml);
  if (html === treasuryHtml) return;
  treasuryHtml = html;
  const rows = treasury.body.querySelector(".v2c-treasury-rows");
  const next = treasury.el.ownerDocument.createElement("div");
  next.innerHTML = barHtml;
  const keyOf = (el: Element): string => (el as HTMLElement).dataset.hudV2Chip ?? el.className;
  const current = rows ? Array.from(rows.children) : [];
  const incoming = Array.from(next.children);
  if (!rows || current.length !== incoming.length || current.some((el, i) => keyOf(el) !== keyOf(incoming[i]!))) {
    treasury.body.innerHTML = html;
    return;
  }
  current.forEach((el, i) => {
    const fresh = incoming[i]!;
    if (el.innerHTML !== fresh.innerHTML) el.innerHTML = fresh.innerHTML;
    if (el.className !== fresh.className) el.className = fresh.className;
  });
};

export const closeTreasury = (): void => treasury?.close();

// ---- Tracker: one summary line, unfolded on tap ----

export const compactTracker = { open: false };

/** "2 need you · Dev 2/3 · Battle 0:42" — the folded tracker, which unfolds into the full one. */
export const trackerSummaryHtml = (input: TrackerInput): string => {
  const needs = trackerNeeds(input).length;
  const limit = Math.max(0, input.buildSlots.limit);
  const busy = Math.min(limit, Math.max(0, input.buildSlots.busy));
  // A FOOD shortage leads Next step (client-hud-v2-food-shortage.ts).
  const next = input.food ? `Short ${input.food.short} FOOD` : input.nextSteps?.[0]?.title;
  const nextAction = topNextStepAction(input);
  const parts = [
    needs > 0 ? `<b class="v2c-track-needs">${needs} need${needs === 1 ? "s" : ""} you</b>` : "",
    // Idle: "Next" takes Dev's place on the one folded line (shorter than "Dev 0/3", so the phone HUD never
    // grows); the steps themselves are behind the tap that unfolds the tracker. Busy slots keep their count,
    // and "Next" follows it only while manpower or coin is low (the only busy-slot next steps).
    needs === 0 && busy === 0 && next ? "" : `<span title="${DEV_SLOTS_HINT}"${hudExplainAttr("dev")}>Dev ${busy}/${limit}</span>`,
    // With an action, "Next ›" is its own button beside this line (below), not a part of the fold toggle.
    needs === 0 && next && !nextAction ? `<b class="v2c-track-next" title="${esc(next)}">Next ›</b>` : "",
    input.flags.length > 0 ? `⚑ ${input.flags.length}` : "",
    input.waypoints.length > 0 ? `→ ${input.waypoints.length} queued` : "",
    input.capture ? `${input.capture.battle ? "Battle" : "Expanding"} ${formatRemaining(input.capture.resolvesAt - input.nowMs)}` : ""
  ].filter(Boolean);
  // Playtest Run 4 ("what do I do next?"): one tap runs the top next step, the same action as its Tracker row.
  const army = armySize(input.flags);
  // A battle's countdown stays readable: Next waits behind the fold meanwhile.
  const nextButton = needs === 0 && next && nextAction && !(army > 0 && input.capture) ? `<button type="button" class="v2c-track-next v2c-track-next-go"${nextAction} title="${esc(next)}">Next ›</button>` : "";
  // Always there once you have an army: it came and went with what the regiments did, and three players lost the way to
  // their page (round 21, pt-oldphone, pt-warlord, pt-grandparent). Lit while the whole army waits with a rival to march on.
  const armyButton = army > 0 ? `<button type="button" class="${idleArmyCount(input.flags) > 0 ? "v2c-track-next " : ""}v2c-track-next-go v2c-track-army" data-hud-v2-open="regiments" aria-label="Regiments: ${army}">Army ${army} ›</button>` : "";
  // Beside both buttons a phone has room for the arrow alone: the line was cut to "I" (round 21, pt-oldphone).
  // Beside Army alone it has room for "1 needs you", not for what follows it: "1 needs you · D" (round 22, pt-grandparent).
  const shown = !armyButton ? parts : nextButton ? [] : needs > 0 ? parts.slice(0, 1) : parts;
  const line = `<button type="button" class="v2c-track-line${input.slotsPulse ? " v2c-track-pulse" : ""}" data-v2c-tracker-toggle aria-expanded="false" aria-label="Tracker: ${parts.length} items, tap to unfold"><span class="v2c-track-caret" aria-hidden="true">▸</span>${shown.join(" · ")}</button>`;
  return line + nextButton + armyButton;
};

/** The top next step's tap action: the first FOOD fix while FOOD is short, else the first next step; "" for none. */
export const topNextStepAction = (input: TrackerInput): string => {
  if (input.food) {
    const step = foodShortageSteps(input.food).find((s) => foodStepActionAttrs(s));
    return step ? foodStepActionAttrs(step) : "";
  }
  const step = input.nextSteps?.[0];
  return step ? nextStepActionAttrs(step) : "";
};

export const compactTrackerHtml = (input: TrackerInput): string => {
  if (!compactTracker.open) return trackerSummaryHtml(input);
  const fold = `<button type="button" class="v2c-track-line v2c-track-line-open" data-v2c-tracker-toggle aria-expanded="true" aria-label="Fold the tracker"><span class="v2c-track-caret" aria-hidden="true">▾</span>Tracker</button>`;
  // The full tracker repeats the slot pips; keep them, they fold the slot list.
  return `${fold}${trackerHtml(input, true) || buildSlotsHtml(input.buildSlots, input.slotsOpen, input.slotsPulse)}`;
};

// ---- Taps ----

export type CompactClickContext = {
  layer: HTMLElement;
  barHtml: () => string;
  openChip: (chip: string, mode: "toggle" | "open") => void;
  repaintTracker: () => void;
};

/** Handles a tap on the HUD layer the compact way; true when it consumed the tap. */
export const compactLayerClick = (target: Element, ctx: CompactClickContext): boolean => {
  const inTreasury = target.closest(".v2c-treasury");
  if (inTreasury) {
    const chip = target.closest<HTMLElement>("[data-hud-v2-chip]")?.dataset.hudV2Chip;
    if (chip) {
      closeTreasury();
      ctx.openChip(chip, "open");
      return true;
    }
    // The gear (and anything else that opens something) closes the Treasury first, then opens as usual.
    if (target.closest("[data-hud-v2-open]")) closeTreasury();
    return false;
  }
  if (target.closest("#hud-v2-bar [data-hud-v2-chip], #hud-v2-bar .hud-v2-chip-static")) {
    const chip = target.closest<HTMLElement>("[data-hud-v2-chip]")?.dataset.hudV2Chip;
    if (!chip) return false;
    ctx.openChip(chip, "toggle");
    return true;
  }
  if (target.closest("[data-v2c-tracker-toggle]")) {
    compactTracker.open = !compactTracker.open;
    ctx.repaintTracker();
    return true;
  }
  // Jumping to a tracker row folds the tracker so the map shows.
  if (compactTracker.open && target.closest("#hud-v2-tracker [data-hud-v2-focus-x], #hud-v2-tracker [data-hud-v2-open], #hud-v2-tracker [data-hud-v2-beacon], #hud-v2-tracker [data-hud-v2-food-plots]")) {
    compactTracker.open = false;
    ctx.repaintTracker();
  }
  return false;
};

// ---- Back gesture ----

let backEntry: BackHandle | undefined;

/**
 * One history entry while anything closable is open on a phone (a screen, a profile, a hosted panel, the tile
 * panel), so back closes it like Esc does on desktop instead of leaving the game. `onBack` closes the topmost
 * thing; if something is still open, the next frame pushes a fresh entry for it.
 */
export const syncBackEntry = (open: boolean, onBack: () => void): void => {
  if (open && !backEntry) {
    backEntry = pushBackEntry(() => {
      backEntry = undefined;
      onBack();
    });
  } else if (!open && backEntry) {
    backEntry.release();
    backEntry = undefined;
  }
};
