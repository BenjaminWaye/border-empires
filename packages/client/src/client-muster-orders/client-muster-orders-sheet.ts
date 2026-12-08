// The Orders sheet for one of your muster flags: what the flag does on its own once you leave it.
// It replaced the flag's Set Hold / Set Advance / Cancel March buttons (one choice spread over
// several buttons) with one place to pick an order and, for orders that attack, how hard. Looks
// like the effort sheet (client-effort-confirm-sheet-style.css) but is its own overlay: the HUD v2
// battle screen watches for .effort-confirm-overlay and must not mistake this sheet for an attack.

import { MUSTER_ADVANCE_RANGE_STEPS, MUSTER_ATTACK_COST } from "@border-empires/shared";
import { MUSTER_COMMIT_PRESET_MULTIPLIERS, musterCommitPresetAmount, type MusterCommitPreset } from "../client-muster-commit-tab/client-muster-commit-tab.js";
import { describeAdvanceEffort } from "../client-muster-advance-effort/client-muster-advance-effort.js";

export type MusterOrderId = "hold" | "advance";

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
  /** Shown under the title: what the flag is doing now. */
  status: string;
  /** Set while an enemy attack pins the flag: orders that move troops out are refused. */
  siegeReason?: string | undefined;
  /** Added to an attacking order's info line, e.g. that auto-attacks end supply trades. */
  attackNote?: string | undefined;
  /** The flag's current commitment per attack (MusterState.commitManpower), kept unless another effort is picked. */
  commitManpower?: number | undefined;
};

export type MusterOrdersSheetOptions = MusterOrdersSheetInput & {
  /** commitManpower: the picked effort's amount, or the flag's current commitment when none was picked. */
  onConfirm: (order: MusterOrderId, commitManpower: number) => void;
  onCancel?: () => void;
};

const PRESET_LABELS: Record<MusterCommitPreset, string> = { normal: "Normal", extra: "Extra", double: "Double" };

const escapeHtml = (value: string): string =>
  value.replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch] ?? ch);

export const musterOrderChoices = (input: Pick<MusterOrdersSheetInput, "siegeReason">): MusterOrderChoice[] => [
  { id: "hold", name: "Hold the border", line: "Keeps its manpower here, staged for your next attack.", attacks: false },
  {
    id: "advance",
    name: "Clear nearby",
    line: `Attacks Insurgents and enemies within ${MUSTER_ADVANCE_RANGE_STEPS} steps, nearest first, then holds.`,
    attacks: true,
    disabledReason: input.siegeReason
  }
];

/**
 * The order a flag is on now, as the sheet's preselected choice. A MARCH has none (it is a one-off attack),
 * so nothing is selected and Set orders waits for a pick: opening Orders to read the status and pressing
 * the gold button must never call the march off.
 */
export const currentMusterOrder = (mode: MusterOrdersSheetInput["mode"]): MusterOrderId | undefined =>
  mode === "ADVANCE" ? "advance" : mode === "HOLD" ? "hold" : undefined;

const PRESETS = Object.keys(MUSTER_COMMIT_PRESET_MULTIPLIERS) as MusterCommitPreset[];

/** The preset a commitment matches, or undefined for a custom amount (set on the commit slider). */
export const presetForCommit = (commit: number | undefined): MusterCommitPreset | undefined =>
  commit === undefined ? "normal" : PRESETS.find((key) => musterCommitPresetAmount(key, MUSTER_ATTACK_COST) === commit);

export const musterOrdersSheetHtml = (input: MusterOrdersSheetInput): string => {
  const choices = musterOrderChoices(input)
    .map((c) => `<button type="button" class="muster-order" role="radio" data-muster-order="${c.id}"${c.disabledReason ? ` disabled title="${escapeHtml(c.disabledReason)}"` : ""}><span class="muster-order-name">${escapeHtml(c.name)}</span><small>${escapeHtml(c.disabledReason ?? c.line)}</small></button>`)
    .join("");
  const presets = (Object.keys(MUSTER_COMMIT_PRESET_MULTIPLIERS) as MusterCommitPreset[])
    .map((key) => `<button type="button" class="effort-seg-item" data-muster-order-preset="${key}"><span class="effort-seg-name">${PRESET_LABELS[key]}</span><small>${musterCommitPresetAmount(key, MUSTER_ATTACK_COST)} MP</small></button>`)
    .join("");
  return `
    <h3 class="effort-confirm-title">Orders · flag (${input.x}, ${input.y})</h3>
    <p class="effort-confirm-subtitle">${escapeHtml(input.status)}</p>
    <div class="muster-orders" role="radiogroup" aria-label="Order">${choices}</div>
    <div class="effort-section" data-muster-order-effort>
      <div class="effort-section-head"><span class="effort-section-label">Effort per attack</span></div>
      <div class="effort-seg" role="group" aria-label="Effort">${presets}</div>
      <p class="effort-confirm-info" data-muster-order-info></p>
    </div>
    <div class="effort-confirm-actions">
      <button type="button" class="effort-confirm-cancel" data-muster-order-cancel>Cancel</button>
      <button type="button" class="effort-confirm-go" data-muster-order-go>Set orders</button>
    </div>`;
};

let activeTeardown: (() => void) | undefined;

export const hideMusterOrdersSheet = (): void => activeTeardown?.();

/** Opens the sheet; false when there is no DOM to show it in. */
export const showMusterOrdersSheet = (options: MusterOrdersSheetOptions): boolean => {
  if (typeof document === "undefined" || !document.body) return false;
  hideMusterOrdersSheet();
  const choices = musterOrderChoices(options);
  // A disabled current order (Clear nearby under siege) is left unselected, not swapped for Hold.
  let order: MusterOrderId | undefined = currentMusterOrder(options.mode);
  if (order && choices.find((c) => c.id === order)?.disabledReason) order = undefined;
  // An advancing flag keeps its effort (even a custom one) unless another is picked.
  let preset: MusterCommitPreset | undefined = presetForCommit(options.mode === "ADVANCE" ? options.commitManpower : undefined);

  const overlay = document.createElement("div");
  overlay.className = "muster-orders-overlay";
  overlay.setAttribute("role", "presentation");
  const card = document.createElement("div");
  card.className = "effort-confirm-card muster-orders-card";
  card.setAttribute("role", "dialog");
  card.setAttribute("aria-label", `Orders for flag (${options.x}, ${options.y})`);
  card.innerHTML = musterOrdersSheetHtml(options);
  const goButton = card.querySelector<HTMLButtonElement>("[data-muster-order-go]");
  overlay.appendChild(card);

  const effort = card.querySelector<HTMLElement>("[data-muster-order-effort]");
  const info = card.querySelector<HTMLElement>("[data-muster-order-info]");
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
    const attacks = choices.find((c) => c.id === order)?.attacks ?? false;
    if (effort) effort.hidden = !attacks;
    const effortLine = preset ? describeAdvanceEffort(preset) : `Keeps its current ${options.commitManpower} MP per attack.`;
    if (info) info.textContent = attacks ? [effortLine, options.attackNote].filter(Boolean).join(" ") : "";
    if (goButton) goButton.disabled = order === undefined;
  };
  const teardown = (): void => {
    document.removeEventListener("keydown", onKey);
    overlay.remove();
    if (activeTeardown === teardown) activeTeardown = undefined;
  };
  const cancel = (): void => {
    teardown();
    options.onCancel?.();
  };
  const confirm = (): void => {
    if (!order) return;
    teardown();
    options.onConfirm(order, preset ? musterCommitPresetAmount(preset, MUSTER_ATTACK_COST) : options.commitManpower ?? MUSTER_ATTACK_COST);
  };
  const onKey = (event: KeyboardEvent): void => {
    if (event.key === "Escape") cancel();
  };
  card.addEventListener("click", (event) => {
    const target = event.target instanceof Element ? event.target : null;
    const pick = target?.closest<HTMLButtonElement>("[data-muster-order]");
    if (pick && !pick.disabled) order = pick.dataset.musterOrder as MusterOrderId;
    const effortPick = target?.closest<HTMLElement>("[data-muster-order-preset]");
    if (effortPick) preset = effortPick.dataset.musterOrderPreset as MusterCommitPreset;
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
