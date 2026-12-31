// The "break truce / break alliance?" confirmation shown when a player
// presses Launch Attack on a truced or allied empire (or Break Truce
// directly). Lists what breaking the pact costs before anything is sent.
// Self-contained DOM overlay like client-effort-confirm-sheet.ts, and reuses
// its card styling, but with its own overlay class and data attributes so the
// HUD v2 battle screen (which watches the effort sheet) never mistakes a
// pact confirmation for a launched attack.
import {
  BROKEN_ALLIANCE_OPINION_PENALTY,
  BROKEN_PACT_OPINION_WINDOW_DAYS,
  BROKEN_TRUCE_GRUDGE_OPINION_PENALTY,
  BROKEN_TRUCE_REPUTATION_OPINION_PENALTY,
  BROKEN_TRUCE_REPUTATION_OPINION_PENALTY_CAP
} from "@border-empires/shared";
import { TRUCE_BREAK_LOCKOUT_MS } from "@border-empires/game-domain";

export type BreakPactSheetOptions = {
  title: string;
  subtitle: string;
  consequences: string[];
  confirmLabel: string;
  onConfirm: () => void;
  /** Gives something away for good: the confirm button is plain red-edged, not the gold every "go ahead" button has. */
  danger?: boolean;
  /** Runs when the player backs out (Cancel or Escape), not when another sheet replaces this one. */
  onCancel?: () => void;
  /** Set as the card's `data-sheet`, so other UI (the tutorial guide's outline) can find this sheet. */
  sheetId?: string;
};

const HOUR_MS = 60 * 60_000;

/** What breaking a truce with `targetName` means for the breaker, one line each. */
export const breakTruceConsequences = (targetName: string): string[] => [
  `The truce with ${targetName} ends immediately and you can attack them.`,
  `You can't make or accept new truces for ${Math.round(TRUCE_BREAK_LOCKOUT_MS / HOUR_MS)} hours.`,
  `Every other AI ruler thinks less of you: −${BROKEN_TRUCE_REPUTATION_OPINION_PENALTY} opinion for ${BROKEN_PACT_OPINION_WINDOW_DAYS} days per broken truce (up to −${BROKEN_TRUCE_REPUTATION_OPINION_PENALTY_CAP}).`,
  `If ${targetName} is an AI ruler, it holds a grudge for the rest of the Sector Contest (−${BROKEN_TRUCE_GRUDGE_OPINION_PENALTY} opinion) and will never bind itself by oath to you.`,
  "The broken truce is shown on your profile for the rest of the Sector Contest."
];

/** What breaking an oath of fealty with `targetName` means for the breaker, one line each. */
export const breakAllianceConsequences = (targetName: string): string[] => [
  `Your oath of fealty with ${targetName} will be broken in 24 hours. Until then it holds.`,
  `You can attack ${targetName} once the 24 hours have passed. No attack or muster flag is queued now.`,
  `${targetName} is told right away that you are breaking the oath.`,
  `If ${targetName} is an AI ruler, it thinks less of you: −${BROKEN_ALLIANCE_OPINION_PENALTY} opinion for ${BROKEN_PACT_OPINION_WINDOW_DAYS} days.`
];

const escapeHtml = (value: string): string =>
  value.replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch] ?? ch);

export type ConfirmSheetInstance = {
  /** Shows the sheet, replacing this instance's open one; returns false when there is no DOM to show it in. */
  show: (options: BreakPactSheetOptions) => boolean;
  /** Closes this instance's open sheet without confirming. Safe to call when none is shown. */
  hide: () => void;
  /** Backs out of this instance's open sheet, as Cancel does. Safe to call when none is shown. */
  cancel: () => void;
};

// Every open sheet, from every instance, oldest first: Escape backs out of the top one only.
const openSheets: Array<{ cancel: () => void }> = [];

/**
 * A sheet slot of its own. The shared pact slot (showBreakPactSheet) closes whatever it showed before without its
 * onCancel; a flow that must never be dropped that way (the town tier upgrade confirm) takes its own instance.
 * `closeOthersOnShow`: opening this sheet backs out of every other open sheet first (their onCancel runs), so it
 * never stacks over a sheet the player can no longer see.
 */
export const createConfirmSheet = (settings: { closeOthersOnShow?: boolean } = {}): ConfirmSheetInstance => {
  let activeSheet: { teardown: () => void; cancel: () => void } | undefined;
  const hide = (): void => activeSheet?.teardown();
  const show = (options: BreakPactSheetOptions): boolean => {
    if (typeof document === "undefined" || !document.body) return false;
    hide();
    if (settings.closeOthersOnShow) for (const other of [...openSheets].reverse()) other.cancel();
    let closed = false;
    const overlay = document.createElement("div");
    overlay.className = "break-pact-overlay";
    overlay.setAttribute("role", "presentation");
    const card = document.createElement("div");
    card.className = "effort-confirm-card break-pact-card";
    card.setAttribute("role", "alertdialog");
    card.setAttribute("aria-label", options.title);
    if (options.sheetId) card.dataset.sheet = options.sheetId;
    card.innerHTML = `
      <h3 class="effort-confirm-title">${escapeHtml(options.title)}</h3>
      <p class="effort-confirm-subtitle">${escapeHtml(options.subtitle)}</p>
      <ul class="break-pact-consequences">${options.consequences.map((line) => `<li>${escapeHtml(line)}</li>`).join("")}</ul>
      <div class="effort-confirm-actions">
        <button type="button" class="effort-confirm-cancel" data-pact-cancel>Cancel</button>
        <button type="button" class="effort-confirm-go${options.danger ? " break-pact-danger" : ""}" data-pact-go>${escapeHtml(options.confirmLabel)}</button>
      </div>
    `;
    overlay.appendChild(card);
    const teardown = (): void => {
      if (closed) return;
      closed = true;
      const index = openSheets.indexOf(entry);
      if (index >= 0) openSheets.splice(index, 1);
      document.removeEventListener("keydown", onKey);
      overlay.remove();
      activeSheet = undefined;
    };
    const confirm = (): void => {
      if (closed) return;
      teardown();
      options.onConfirm();
    };
    const cancel = (): void => {
      if (closed) return;
      teardown();
      options.onCancel?.();
    };
    const entry = { cancel: () => cancel() };
    const onKey = (event: KeyboardEvent): void => {
      // One Escape, one sheet: only the top sheet backs out (a lower sheet's listener sees the handled event).
      if (event.key !== "Escape" || event.defaultPrevented || openSheets[openSheets.length - 1] !== entry) return;
      event.preventDefault();
      cancel();
    };
    card.querySelector<HTMLButtonElement>("[data-pact-cancel]")?.addEventListener("click", cancel);
    card.querySelector<HTMLButtonElement>("[data-pact-go]")?.addEventListener("click", confirm);
    document.addEventListener("keydown", onKey);
    document.body.appendChild(overlay);
    activeSheet = { teardown, cancel };
    openSheets.push(entry);
    // Focus Cancel, not the destructive button, so a stray Enter backs out.
    card.querySelector<HTMLButtonElement>("[data-pact-cancel]")?.focus();
    return true;
  };
  return { show, hide, cancel: () => activeSheet?.cancel() };
};

const pactSheet = createConfirmSheet();

/** Closes the open pact sheet without confirming. Safe to call when none is shown. */
export const hideBreakPactSheet = (): void => pactSheet.hide();

/** Backs out of the open pact sheet: the player has moved on to another tile. */
export const cancelBreakPactSheet = (): void => pactSheet.cancel();

/** Shows the sheet; returns false when there is no DOM to show it in. */
export const showBreakPactSheet = (options: BreakPactSheetOptions): boolean => pactSheet.show(options);
