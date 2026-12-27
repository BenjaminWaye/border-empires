// The Orders sheet for one of your muster flags: what the flag does on its own once you leave it.
// It replaced the flag's Set Hold / Set Advance / Cancel March buttons (one choice spread over
// several buttons) with one place to pick an order, for orders that attack how hard, and how much
// of the pool the flag may hold for them. The orders (MusterState.focus,
// packages/shared/src/muster-orders/) are Hold the border, Clear nearby, Take towns and Inflict
// losses on a named House (client-muster-order-houses.ts lists the ones in reach). Looks
// like the effort sheet (client-effort-confirm-sheet-style.css) but is its own overlay: the HUD v2
// battle screen watches for .effort-confirm-overlay and must not mistake this sheet for an attack.
// It is a low panel docked at the bottom (owner 2026-12-09): the map above stays in view and takes
// taps, and the order's targets are marked on it as you pick (onPreview), so one Set orders sends.

import { HOLD_BORDER_RANGE_STEPS, MUSTER_ADVANCE_RANGE_STEPS, MUSTER_ATTACK_COST, MUSTER_STALE_MS } from "@border-empires/shared";
import { musterCommitPresetAmount, musterCommitPresets, type MusterCommitPreset } from "../client-muster-commit-tab/client-muster-commit-tab.js";
import { flagsFillFromRegimentsOnly } from "../client-regiments/client-regiments-flag-note.js";
import { advanceEffortPresetNote, describeAdvanceEffort } from "../client-muster-advance-effort/client-muster-advance-effort.js";
import type { OrderHouse } from "./client-muster-order-houses.js";
import { spendLimitHtml, spendLimitLabel } from "./client-muster-order-spend.js";

export type MusterOrderId = "stay" | "hold" | "advance" | "towns" | "losses";

/**
 * What Set orders sends: the order, the manpower per attack (the picked effort's amount, or the flag's
 * current commitment when none was picked), the House for Inflict losses, and the spending limit (0: none).
 */
export type MusterOrderChoiceMade = { order: MusterOrderId; commitManpower: number; houseId: string | undefined; spendCap: number };

export type MusterOrderChoice = {
  id: MusterOrderId;
  name: string;
  line: string;
  /** Orders that attack take an effort level. */
  attacks: boolean;
  /** Greyed with this reason (e.g. the flag is under siege). */
  disabledReason?: string | undefined;
};

export type MusterOrdersSheetInput = {
  x: number;
  y: number;
  mode: "HOLD" | "ADVANCE" | "MARCH";
  /** The flag's current orders (MusterState.focus / focusOwnerId). */
  focus?: "BORDER" | "TOWNS" | "LOSSES" | undefined;
  focusOwnerId?: string | undefined;
  /** Houses an Inflict losses order can name (none: the order is greyed out). */
  houses?: readonly OrderHouse[] | undefined;
  /** Shown under the title: what the flag is doing now. */
  status: string;
  /** Set while an enemy attack pins the flag: orders that move troops out are refused. */
  siegeReason?: string | undefined;
  /** Added to an attacking order's info line, e.g. that auto-attacks end supply trades. */
  attackNote?: string | undefined;
  /** The flag's current commitment per attack (MusterState.commitManpower), kept unless another effort is picked. */
  commitManpower?: number | undefined;
};

type OptionalSpendLimit = { flagCap?: number | undefined; spendCap?: number | undefined };

export type MusterOrdersSheetOptions = MusterOrdersSheetInput & OptionalSpendLimit & {
  onConfirm: (choice: MusterOrderChoiceMade) => void;
  onCancel?: () => void;
  /**
   * The picked order and House on every change, and (undefined, undefined) when the sheet closes: the map
   * preview. What it returns is shown as the panel's preview line (what the map marks, or why nothing).
   */
  onPreview?: (order: MusterOrderId | undefined, houseId: string | undefined) => string | void;
};

/** A flag is taken down this long after it was raised; new orders don't restart the count (MusterState.setAt). */
const FLAG_LIFE_DAYS = MUSTER_STALE_MS / 86_400_000;

const PRESET_LABELS: Record<MusterCommitPreset, string> = { light: "Light", normal: "Normal", extra: "Extra", double: "Double" };

const escapeHtml = (value: string): string =>
  value.replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch] ?? ch);

/** With regiments on, what an attacking order risks (playtest 2026-12-26: losing the flag was "a nasty surprise"). */
export const REGIMENT_FLAG_STAKE_LINE = "If its last regiment falls attacking, you lose the flag and its tile.";

/** With regiments on, each order in a few words (owner 2026-12-27: "this is a game not a book"). */
const REGIMENT_ORDER_LINES: Record<MusterOrderId, string> = {
  stay: "Attacks nothing.",
  hold: `Retakes frontier within ${HOLD_BORDER_RANGE_STEPS} steps.`,
  advance: `Attacks enemies within ${MUSTER_ADVANCE_RANGE_STEPS} steps.`,
  towns: "Attacks toward the nearest enemy town.",
  losses: "Attacks one House's flags and supply lines first."
};

export const musterOrderChoices = (input: Pick<MusterOrdersSheetInput, "siegeReason" | "houses">): MusterOrderChoice[] =>
  baseMusterOrderChoices(input).map((choice) =>
    flagsFillFromRegimentsOnly() ? { ...choice, line: `${REGIMENT_ORDER_LINES[choice.id]}${choice.attacks ? ` ${REGIMENT_FLAG_STAKE_LINE}` : ""}` } : choice);

const baseMusterOrderChoices = (input: Pick<MusterOrdersSheetInput, "siegeReason" | "houses">): MusterOrderChoice[] => [
  {
    id: "stay",
    name: "Stay",
    line: "Keeps its manpower here, staged for your next attack. Attacks nothing on its own.",
    attacks: false
  },
  {
    id: "hold",
    name: "Hold the border",
    line: `Stays here and retakes enemy frontier within ${HOLD_BORDER_RANGE_STEPS} steps. Never attacks settled land.`,
    // It fights, so it takes the flag's effort, and like any attack it waits out a siege.
    attacks: true,
    disabledReason: input.siegeReason
  },
  {
    id: "advance",
    name: "Clear nearby",
    line: `Attacks Insurgents and enemies within ${MUSTER_ADVANCE_RANGE_STEPS} steps, nearest first, then holds. Works while you are away, until the flag is ${FLAG_LIFE_DAYS} days old.`,
    attacks: true,
    disabledReason: input.siegeReason
  },
  {
    id: "towns",
    name: "Take towns",
    line: "Pushes toward the nearest enemy town you know of. With none, digs into one enemy House's land to find one.",
    attacks: true,
    disabledReason: input.siegeReason
  },
  {
    id: "losses",
    name: "Inflict losses",
    line: "Hits one House's muster flags, relay beacons and supply lines first, digging into its land to find them.",
    attacks: true,
    disabledReason: input.siegeReason ?? ((input.houses?.length ?? 0) === 0 ? "No rival House's land in reach" : undefined)
  }
];

/** The order a flag is on now, as the sheet's preselected choice (a MARCH has none: it was a one-off attack). */
export const currentMusterOrder = (mode: MusterOrdersSheetInput["mode"], focus?: MusterOrdersSheetInput["focus"]): MusterOrderId | undefined =>
  mode === "MARCH" ? undefined : mode === "HOLD" ? (focus === "BORDER" ? "hold" : "stay") : focus === "TOWNS" ? "towns" : focus === "LOSSES" ? "losses" : "advance";

// Light (1:1) only with regiments on: without them it would commit less than a tile's own cost.
const presetKeys = (): MusterCommitPreset[] => musterCommitPresets(flagsFillFromRegimentsOnly());

/** The preset a commitment matches, or undefined for a custom amount (set on the commit slider). */
export const presetForCommit = (commit: number | undefined): MusterCommitPreset | undefined =>
  commit === undefined ? "normal" : presetKeys().find((key) => musterCommitPresetAmount(key, MUSTER_ATTACK_COST) === commit);

const housesHtml = (houses: readonly OrderHouse[] | undefined): string =>
  houses && houses.length > 0
    ? `<div class="effort-section" data-muster-order-houses hidden>
      <div class="effort-section-head"><span class="effort-section-label">Target House</span></div>
      <div class="effort-seg" role="radiogroup" aria-label="Target House">${houses.map((h) => `<button type="button" class="effort-seg-item" role="radio" data-muster-order-house="${escapeHtml(h.id)}"><span class="effort-seg-name">${escapeHtml(h.name)}</span></button>`).join("")}</div>
    </div>`
    : "";

export const musterOrdersSheetHtml = (input: MusterOrdersSheetInput & OptionalSpendLimit): string => {
  const choices = musterOrderChoices(input)
    .map((c) => `<button type="button" class="muster-order" role="radio" data-muster-order="${c.id}" title="${escapeHtml(c.disabledReason ?? c.line)}"${c.disabledReason ? " disabled" : ""}><span class="muster-order-name">${escapeHtml(c.name)}</span></button>`)
    .join("");
  const presets = presetKeys()
    .map((key) => `<button type="button" class="effort-seg-item" data-muster-order-preset="${key}"><span class="effort-seg-name">${PRESET_LABELS[key]}</span><small>${advanceEffortPresetNote(key)}</small></button>`)
    .join("");
  return `
    <h3 class="effort-confirm-title">Orders · flag (${input.x}, ${input.y})</h3>
    <p class="effort-confirm-subtitle">${escapeHtml(input.status)}</p>
    <div class="muster-orders" role="radiogroup" aria-label="Order">${choices}</div>
    <p class="muster-order-line" data-muster-order-line></p>
    <p class="muster-order-preview" data-muster-order-preview hidden></p>
    ${housesHtml(input.houses)}
    <div class="effort-section" data-muster-order-effort>
      <div class="effort-section-head"><span class="effort-section-label">Effort per attack</span></div>
      <div class="effort-seg" role="group" aria-label="Effort">${presets}</div>
      <p class="effort-confirm-info" data-muster-order-info></p>
    </div>
    ${input.flagCap ? spendLimitHtml({ flagCap: input.flagCap, spendCap: input.spendCap }) : ""}
    <div class="effort-confirm-actions">
      <button type="button" class="effort-confirm-cancel" data-muster-order-cancel>Cancel</button>
      <button type="button" class="effort-confirm-go" data-muster-order-go>Set orders</button>
    </div>`;
};

let activeTeardown: (() => void) | undefined;

export const hideMusterOrdersSheet = (): void => activeTeardown?.();

export const isMusterOrdersSheetOpen = (): boolean => activeTeardown !== undefined;

/** Opens the sheet; false when there is no DOM to show it in. */
export const showMusterOrdersSheet = (options: MusterOrdersSheetOptions): boolean => {
  if (typeof document === "undefined" || !document.body) return false;
  hideMusterOrdersSheet();
  const choices = musterOrderChoices(options);
  // No order is forced: a marching flag, or one whose order a siege now refuses, waits for a pick.
  let order: MusterOrderId | undefined = currentMusterOrder(options.mode, options.focus);
  if (order && choices.find((c) => c.id === order)?.disabledReason) order = undefined;
  // A custom commitment (set on the commit slider) matches no preset and is kept unless one is picked.
  let preset: MusterCommitPreset | undefined = presetForCommit(options.mode === "ADVANCE" || options.focus === "BORDER" ? options.commitManpower : undefined);
  // The flag's current House, or none to pick when it is out of reach: never switch targets silently.
  let houseId: string | undefined = options.focusOwnerId
    ? options.houses?.find((h) => h.id === options.focusOwnerId)?.id
    : options.houses?.[0]?.id;
  let spendCap = options.spendCap && options.flagCap && options.spendCap < options.flagCap ? options.spendCap : 0;

  const overlay = document.createElement("div");
  overlay.className = "muster-orders-overlay";
  overlay.setAttribute("role", "presentation");
  const card = document.createElement("div");
  card.className = "effort-confirm-card muster-orders-card";
  card.setAttribute("role", "dialog");
  card.setAttribute("aria-label", `Orders for flag (${options.x}, ${options.y})`);
  card.innerHTML = musterOrdersSheetHtml(options);
  overlay.appendChild(card);

  const effort = card.querySelector<HTMLElement>("[data-muster-order-effort]");
  const info = card.querySelector<HTMLElement>("[data-muster-order-info]");
  const goButton = card.querySelector<HTMLButtonElement>("[data-muster-order-go]");
  const line = card.querySelector<HTMLElement>("[data-muster-order-line]");
  const previewLine = card.querySelector<HTMLElement>("[data-muster-order-preview]");
  const paint = (): void => {
    for (const btn of Array.from(card.querySelectorAll<HTMLButtonElement>("[data-muster-order]"))) {
      const on = btn.dataset.musterOrder === order;
      btn.setAttribute("aria-checked", String(on));
      btn.classList.toggle("is-active", on);
    }
    for (const btn of Array.from(card.querySelectorAll<HTMLButtonElement>("[data-muster-order-preset]"))) {
      const on = btn.dataset.musterOrderPreset === preset;
      btn.setAttribute("aria-pressed", String(on));
      btn.classList.toggle("is-active", on);
    }
    for (const btn of Array.from(card.querySelectorAll<HTMLButtonElement>("[data-muster-order-house]"))) {
      const on = btn.dataset.musterOrderHouse === houseId;
      btn.setAttribute("aria-checked", String(on));
      btn.classList.toggle("is-active", on);
    }
    const housesSection = card.querySelector<HTMLElement>("[data-muster-order-houses]");
    if (housesSection) housesSection.hidden = order !== "losses";
    const spendLabel = card.querySelector<HTMLElement>("[data-muster-order-spend-value]");
    if (spendLabel && options.flagCap) spendLabel.textContent = spendLimitLabel(spendCap, options.flagCap);
    const attacks = choices.find((c) => c.id === order)?.attacks ?? false;
    if (effort) effort.hidden = !attacks;
    const effortLine = preset ? describeAdvanceEffort(preset) : `Keeps its current ${options.commitManpower} MP per attack.`;
    if (info) info.textContent = attacks ? [effortLine, options.attackNote].filter(Boolean).join(" ") : "";
    const waitingFor = order === undefined ? "Pick an order" : order === "losses" && !houseId ? "Pick a House" : undefined;
    if (goButton) {
      goButton.disabled = waitingFor !== undefined;
      goButton.textContent = waitingFor ?? "Set orders";
    }
    const picked = choices.find((c) => c.id === order);
    if (line) line.textContent = picked ? picked.line : options.siegeReason ?? "Pick what the flag does on its own.";
    const shown = options.onPreview?.(order, order === "losses" ? houseId : undefined);
    if (previewLine) {
      previewLine.hidden = !shown;
      previewLine.textContent = shown || "";
    }
  };
  const teardown = (): void => {
    document.removeEventListener("keydown", onKey);
    overlay.remove();
    if (activeTeardown === teardown) activeTeardown = undefined;
    options.onPreview?.(undefined, undefined);
  };
  const cancel = (): void => {
    teardown();
    options.onCancel?.();
  };
  const confirm = (): void => {
    if (!order || (order === "losses" && !houseId)) return;
    teardown();
    const commitManpower = preset ? musterCommitPresetAmount(preset, MUSTER_ATTACK_COST) : options.commitManpower ?? MUSTER_ATTACK_COST;
    options.onConfirm({ order, commitManpower, houseId: order === "losses" ? houseId : undefined, spendCap });
  };
  const onKey = (event: KeyboardEvent): void => {
    if (event.key !== "Escape") return;
    // Closes the panel only: the map's own Escape (client-map-input.ts) would also cancel captures and marches.
    event.stopPropagation();
    cancel();
  };
  const slider = card.querySelector<HTMLInputElement>("[data-muster-order-spend]");
  slider?.addEventListener("input", () => {
    const value = Number(slider.value);
    spendCap = options.flagCap && value < options.flagCap ? value : 0;
    paint();
  });
  card.addEventListener("click", (event) => {
    const target = event.target instanceof Element ? event.target : null;
    const pick = target?.closest<HTMLButtonElement>("[data-muster-order]");
    if (pick && !pick.disabled) order = pick.dataset.musterOrder as MusterOrderId;
    const effortPick = target?.closest<HTMLElement>("[data-muster-order-preset]");
    if (effortPick) preset = effortPick.dataset.musterOrderPreset as MusterCommitPreset;
    const housePick = target?.closest<HTMLElement>("[data-muster-order-house]");
    if (housePick) houseId = housePick.dataset.musterOrderHouse;
    if (target?.closest("[data-muster-order-cancel]")) return cancel();
    if (target?.closest("[data-muster-order-go]")) return confirm();
    paint();
  });
  document.addEventListener("keydown", onKey);
  document.body.appendChild(overlay);
  activeTeardown = teardown;
  paint();
  return true;
};
