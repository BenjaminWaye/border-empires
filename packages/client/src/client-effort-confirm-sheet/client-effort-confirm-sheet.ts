import { flagFoldHtml, paintFlagFold } from "./client-effort-flag-fold.js";
import { isWarningNote } from "../client-attack-sheet-notes/client-attack-sheet-notes.js";
import { renderScopeSection, wireScopeSection, type EffortSheetScope } from "./client-effort-scope-section.js";
import { renderFlagSpotSection, wireFlagSpotSection, type EffortSheetFlagSpots } from "./client-effort-flag-spot-section.js";
import { renderGoGateSection, wireGoGateSection, type EffortGoGate } from "./client-effort-go-gate-section.js";
import { renderFlagOrderSection, wireFlagOrderSection, type EffortSheetFlagOrders } from "./client-effort-flag-order-section.js";
import { musterCommitPresetAmount, musterCommitPresets, type MusterCommitPreset } from "../client-muster-commit-tab/client-muster-commit-tab.js";

// The effort-level (Normal / Extra / Double, per docs/replenishment-update-
// plan.md D6) confirm sheet shared by every "commit manpower to a fight"
// entry point: March To and March Attack (client-arrow-gesture-confirm-
// sheet.ts) and Launch Attack (client-launch-attack-effort.ts). Self-
// contained DOM overlay mounted on document.body and torn down on dismiss --
// same pattern as client-trickle-pick-modal.ts -- rather than reusing the
// tile-menu element, since the target tile may be off-screen. At most one
// sheet is shown at a time; opening a new one closes the previous one
// (calling its onCancel).

export type EffortConfirmSheetOptions = {
  title: string;
  subtitle?: string;
  /** Minimum commitment for one attack -- the target's own muster floor. */
  floor: number;
  /** Slider maximum (the player's whole manpower pool, same as the muster commit tab). */
  cap: number;
  /**
   * "slider": an absolute-manpower slider plus preset buttons, for one target.
   * "presets": preset buttons only, for several targets with different
   * floors -- the caller applies the chosen preset's multiplier per target.
   * "none": no effort controls, for targets where extra manpower buys
   * nothing; used when the sheet is only asking where to raise a flag.
   */
  mode: "slider" | "presets" | "none";
  /** The small line under each preset; its manpower ("60 MP") when absent. With regiments on, a ratio ("2:1"). */
  presetNote?: (preset: MusterCommitPreset, amount: number) => string;
  /** Where to raise a new muster flag, when the attack would raise one. */
  flagSpots?: EffortSheetFlagSpots;
  /** What a new muster flag does after the attack (Launch Attack, client-launch-flag-orders.ts). */
  flagOrders?: EffortSheetFlagOrders;
  /** This tile or the whole connected region, when the target has one (Launch Attack). */
  targetScope?: EffortSheetScope;
  /** The effort to open on, when the sheet reopens for another scope; Normal otherwise. */
  preset?: MusterCommitPreset | undefined;
  confirmLabel?: string;
  /** Live info line under the controls (e.g. win chance); re-run on every change and on a short timer. */
  describe?: (commitManpower: number, preset: MusterCommitPreset | undefined) => string;
  /** Second live line, for how long the attack's muster flag takes to fill (client-muster-fill-eta.ts); hidden when empty. */
  note?: (commitManpower: number, preset: MusterCommitPreset | undefined) => string;
  /** Lines behind a "Details" button: the march card was eight lines of small print (six-player playtest 2027-01-01, pt-oldphone and pt-grandparent). */
  details?: (commitManpower: number, preset: MusterCommitPreset | undefined) => string;
  /**
   * Why Go is held for this choice, if it is (client-effort-go-gate-section.ts): no land route, or a draw above
   * the pool that needs the player's explicit override. Re-run on every change and refresh.
   */
  goGate?: (commitManpower: number, preset: MusterCommitPreset | undefined) => EffortGoGate | undefined;
  onChange?: (commitManpower: number) => void;
  /** `preset` is undefined when the player dragged the slider off a preset. */
  onConfirm: (commitManpower: number, preset: MusterCommitPreset | undefined) => void;
  onCancel?: () => void;
};

export type EffortConfirmSheetHandle = { close: () => void };

const PRESET_LABELS: Record<MusterCommitPreset, string> = { light: "Light", normal: "Normal", extra: "Extra", double: "Double" };
const DESCRIBE_REFRESH_MS = 400;

let activeSheet: { overlay: HTMLDivElement; teardown: () => void } | undefined;

/** Closes whichever effort sheet is open, without confirming. Safe to call when none is shown. */
export const hideEffortConfirmSheet = (): void => {
  activeSheet?.teardown();
};

export const isEffortConfirmSheetOpen = (): boolean => activeSheet !== undefined;

const escapeHtml = (value: string): string =>
  value.replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch] ?? ch);

// A sheet with a preset note is sized in regiments (client-regiments-attack-sheet.ts), and only it offers Light (1:1).
const presetAmounts = (floor: number, cap: number, withLight = false): Array<{ key: MusterCommitPreset; amount: number }> =>
  musterCommitPresets(withLight).map((key) => ({
    key,
    amount: Math.min(cap, musterCommitPresetAmount(key, floor))
  }));

const noteHtml = (note: string): string =>
  note.split("\n").map((line) => (isWarningNote(line) ? `<span class="effort-confirm-warning">${escapeHtml(line)}</span>` : escapeHtml(line))).join("\n");

export const showEffortConfirmSheet = (options: EffortConfirmSheetOptions): EffortConfirmSheetHandle | undefined => {
  if (typeof document === "undefined" || !document.body) return undefined;
  hideEffortConfirmSheet();

  const floor = Math.max(1, options.floor);
  const cap = Math.max(floor, options.cap);
  const presets = presetAmounts(floor, cap, Boolean(options.presetNote));
  let preset: MusterCommitPreset | undefined = options.preset ?? "normal";
  let commitManpower = presets.find((p) => p.key === preset)?.amount ?? floor;
  let closed = false;
  let refreshTimer: ReturnType<typeof setInterval> | undefined;

  const overlay = document.createElement("div");
  overlay.className = "effort-confirm-overlay";
  overlay.setAttribute("role", "presentation");

  // Look lives in client-effort-confirm-sheet-style.css (the steampunk
  // brass-panel tokens the tile menu uses), not inline styles -- the sheet
  // used to hard-code the pre-reskin navy palette and stood out from every
  // other panel in the game.
  const card = document.createElement("div");
  card.className = "effort-confirm-card";
  card.setAttribute("role", "dialog");
  card.setAttribute("aria-modal", "false");
  card.setAttribute("aria-label", options.title);
  card.innerHTML = `
    <h3 class="effort-confirm-title">${escapeHtml(options.title)}</h3>
    ${options.subtitle ? `<p class="effort-confirm-subtitle">${escapeHtml(options.subtitle)}</p>` : ""}
    ${options.targetScope ? renderScopeSection(options.targetScope) : ""}
    ${
      options.mode === "none"
        ? ""
        : `<div class="effort-section">
      <div class="effort-section-head">
        <span class="effort-section-label">Effort</span>
        ${options.mode === "slider" ? `<span class="effort-confirm-readout"><b data-effort-value>${commitManpower}</b> MP</span>` : ""}
      </div>
      <div class="effort-seg effort-confirm-presets" role="group" aria-label="Effort">
      ${presets
        .map(
          ({ key, amount }) =>
            `<button type="button" class="effort-seg-item effort-confirm-preset" data-effort-preset="${key}" data-effort-amount="${amount}"><span class="effort-seg-name">${PRESET_LABELS[key]}</span><small>${escapeHtml(options.presetNote ? options.presetNote(key, amount) : `${amount} MP`)}</small></button>`
        )
        .join("")}
      </div>
      ${
        options.mode === "slider"
          ? `<input type="range" class="effort-confirm-range" data-effort-slider aria-label="Manpower to commit" min="${floor}" max="${cap}" value="${commitManpower}" />`
          : ""
      }
    </div>`
    }
    <p class="effort-confirm-info" data-effort-info></p>
    ${options.note ? `<p class="effort-confirm-fill" data-effort-fill hidden></p>` : ""}
    ${options.details ? `<button type="button" class="effort-confirm-details" data-effort-details aria-expanded="false" hidden>Details ▸</button><p class="effort-confirm-fill" data-effort-details-lines hidden></p>` : ""}
    ${flagFoldHtml(`${options.flagSpots ? renderFlagSpotSection(options.flagSpots) : ""}${options.flagOrders ? renderFlagOrderSection(options.flagOrders) : ""}`)}
    ${options.goGate ? renderGoGateSection() : ""}
    <div class="effort-confirm-actions">
      <button type="button" class="effort-confirm-cancel" data-effort-cancel>Cancel</button>
      <button type="button" class="effort-confirm-go" data-effort-go>${escapeHtml(options.confirmLabel ?? "Go")}</button>
    </div>
  `;
  overlay.appendChild(card);

  const slider = card.querySelector<HTMLInputElement>("[data-effort-slider]");
  const valueEl = card.querySelector<HTMLElement>("[data-effort-value]");
  const infoEl = card.querySelector<HTMLElement>("[data-effort-info]");
  const fillEl = card.querySelector<HTMLElement>("[data-effort-fill]");
  const detailsBtn = card.querySelector<HTMLButtonElement>("[data-effort-details]");
  const detailsEl = card.querySelector<HTMLElement>("[data-effort-details-lines]");
  let detailsOpen = false;
  detailsBtn?.addEventListener("click", () => {
    detailsOpen = !detailsOpen;
    refresh();
  });
  const presetButtons = Array.from(card.querySelectorAll<HTMLButtonElement>("[data-effort-preset]"));
  const goBtn = card.querySelector<HTMLButtonElement>("[data-effort-go]");
  // refresh is a const arrow declared below; the toggle only runs on a later click.
  const gate = options.goGate ? wireGoGateSection(card, goBtn, () => refresh()) : undefined;

  const refresh = (): void => {
    paintFlagFold(card);
    if (slider) {
      slider.value = String(commitManpower);
      // Drives the brass fill left of the thumb (WebKit has no ::-range-progress).
      slider.style.setProperty("--effort-fill", `${cap > floor ? ((commitManpower - floor) / (cap - floor)) * 100 : 100}%`);
    }
    if (valueEl) valueEl.textContent = String(commitManpower);
    for (const btn of presetButtons) {
      const selected = btn.dataset.effortPreset === preset;
      btn.setAttribute("aria-pressed", String(selected));
      btn.classList.toggle("is-active", selected);
    }
    if (infoEl && options.describe) infoEl.textContent = options.describe(commitManpower, preset);
    if (fillEl && options.note) {
      const note = options.note(commitManpower, preset);
      fillEl.innerHTML = noteHtml(note);
      fillEl.hidden = note === "";
    }
    if (detailsBtn && detailsEl && options.details) {
      const details = options.details(commitManpower, preset);
      detailsEl.innerHTML = noteHtml(details);
      detailsEl.hidden = details === "" || !detailsOpen;
      detailsBtn.hidden = details === "";
      detailsBtn.textContent = detailsOpen ? "Details ▾" : "Details ▸";
      detailsBtn.setAttribute("aria-expanded", String(detailsOpen));
    }
    gate?.update(options.goGate?.(commitManpower, preset));
  };
  const changed = (): void => {
    refresh();
    options.onChange?.(commitManpower);
  };

  const teardown = (): void => {
    if (closed) return;
    closed = true;
    if (refreshTimer) clearInterval(refreshTimer);
    document.removeEventListener("keydown", onKey);
    if (overlay.parentNode) overlay.parentNode.removeChild(overlay);
    if (activeSheet?.overlay === overlay) activeSheet = undefined;
  };
  const cancel = (): void => {
    if (closed) return;
    teardown();
    options.onCancel?.();
  };
  const confirm = (): void => {
    if (closed || (gate && !gate.allowsGo())) return;
    teardown();
    options.onConfirm(commitManpower, preset);
  };
  const onKey = (event: KeyboardEvent): void => {
    if (event.key === "Escape") cancel();
    else if (event.key === "Enter" && !(event.target instanceof HTMLButtonElement)) {
      event.preventDefault();
      confirm();
    }
  };

  if (slider) {
    slider.oninput = () => {
      commitManpower = Number(slider.value);
      preset = presets.find((p) => p.amount === commitManpower)?.key;
      changed();
    };
  }
  for (const btn of presetButtons) {
    btn.onclick = () => {
      const amount = Number(btn.dataset.effortAmount);
      if (!Number.isFinite(amount)) return;
      commitManpower = amount;
      preset = btn.dataset.effortPreset as MusterCommitPreset;
      changed();
    };
  }
  if (options.flagSpots) wireFlagSpotSection(card, options.flagSpots, refresh);
  if (options.flagOrders) wireFlagOrderSection(card, options.flagOrders, refresh);
  if (options.targetScope) wireScopeSection(card, options.targetScope, () => preset);
  card.querySelector<HTMLButtonElement>("[data-effort-cancel]")?.addEventListener("click", cancel);
  goBtn?.addEventListener("click", confirm);

  document.addEventListener("keydown", onKey);
  document.body.appendChild(overlay);
  activeSheet = { overlay, teardown: cancel };
  refresh();
  options.onChange?.(commitManpower);
  if (options.describe || options.note || options.goGate) refreshTimer = setInterval(refresh, DESCRIBE_REFRESH_MS);
  goBtn?.focus();
  return { close: cancel };
};
