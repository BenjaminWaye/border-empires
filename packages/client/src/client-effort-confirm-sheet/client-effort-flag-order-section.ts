// The "Then the flag" row of the effort confirm sheet: what the muster flag a Launch Attack raises does
// once the attack has gone out (client-launch-flag-orders.ts). Shown only when the attack raises a new
// flag. One segment per order; the picked one says what it does underneath (a phone has no tooltips).
import type { MusterOrderId } from "../client-muster-orders/client-muster-orders-sheet.js";

export type EffortSheetFlagOrders = {
  choices: ReadonlyArray<{ id: MusterOrderId; label: string; hint: string }>;
  /** Index of the segment selected when the sheet opens. */
  selected: number;
  onSelect: (index: number) => void;
};

const escapeHtml = (value: string): string =>
  value.replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch] ?? ch);

export const renderFlagOrderSection = (orders: EffortSheetFlagOrders): string => `
    <div class="effort-section">
      <div class="effort-section-head"><span class="effort-section-label">Then the flag</span></div>
      <div class="effort-seg effort-flag-orders" role="radiogroup" aria-label="What the new flag does after the attack">
        ${orders.choices
          .map(
            (choice, index) =>
              `<button type="button" class="effort-seg-item" role="radio" data-flag-order="${index}" title="${escapeHtml(choice.hint)}" aria-label="${escapeHtml(`${choice.label}: ${choice.hint}`)}"><span class="effort-seg-name">${escapeHtml(choice.label)}</span></button>`
          )
          .join("")}
      </div>
      <p class="effort-flag-order-hint" data-flag-order-hint></p>
    </div>`;

/** Hooks up the segments rendered by renderFlagOrderSection inside `root`. */
export const wireFlagOrderSection = (root: HTMLElement, orders: EffortSheetFlagOrders, onChange: () => void): void => {
  const buttons = Array.from(root.querySelectorAll<HTMLButtonElement>("[data-flag-order]"));
  let selected = Math.min(Math.max(0, orders.selected), Math.max(0, orders.choices.length - 1));
  const hint = root.querySelector<HTMLElement>("[data-flag-order-hint]");
  const paint = (): void => {
    for (const btn of buttons) {
      const isSelected = Number(btn.dataset.flagOrder) === selected;
      btn.setAttribute("aria-checked", String(isSelected));
      btn.classList.toggle("is-active", isSelected);
    }
    if (hint) hint.textContent = orders.choices[selected]?.hint ?? "";
  };
  for (const btn of buttons) {
    btn.onclick = () => {
      selected = Number(btn.dataset.flagOrder);
      paint();
      orders.onSelect(selected);
      onChange();
    };
  }
  paint();
};
