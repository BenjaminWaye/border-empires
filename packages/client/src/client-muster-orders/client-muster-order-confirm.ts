// The confirm step after the Orders sheet (owner feedback 2026-12-08: "I expected to see a preview of the
// orders effect on the map. It should probably be a separate confirm order screen"). The sheet steps
// aside; the map rings what the order will go after (client-muster-order-preview.ts, both renderers) and a
// slim bar at the bottom says what is ringed, with Back (reopens the sheet with the same picks) and
// Confirm orders. It does not cover the map: only the bar takes taps, so the player can still pan to look.

export type MusterOrderConfirmOptions = {
  /** e.g. "Take towns · flag (538, 193)". */
  title: string;
  /** What the rings show, or why there are none (OrderPreviewResult.line). */
  line: string;
  onConfirm: () => void;
  onBack: () => void;
};

const escapeHtml = (value: string): string =>
  value.replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch] ?? ch);

let activeTeardown: (() => void) | undefined;

/** Closes the confirm bar without confirming or going back. Safe when none is shown. */
export const hideMusterOrderConfirm = (): void => activeTeardown?.();

/** Shows the confirm bar; false when there is no DOM to show it in. */
export const showMusterOrderConfirm = (options: MusterOrderConfirmOptions): boolean => {
  if (typeof document === "undefined" || !document.body) return false;
  hideMusterOrderConfirm();
  const dock = document.createElement("div");
  dock.className = "muster-order-confirm";
  const card = document.createElement("div");
  card.className = "effort-confirm-card muster-order-confirm-card";
  card.setAttribute("role", "dialog");
  card.setAttribute("aria-modal", "false");
  card.setAttribute("aria-label", options.title);
  card.innerHTML = `
    <h3 class="effort-confirm-title">${escapeHtml(options.title)}</h3>
    <p class="effort-confirm-subtitle" data-muster-order-confirm-line>${escapeHtml(options.line)}</p>
    <div class="effort-confirm-actions">
      <button type="button" class="effort-confirm-cancel" data-muster-order-confirm-back>Back</button>
      <button type="button" class="effort-confirm-go" data-muster-order-confirm-go>Confirm orders</button>
    </div>`;
  dock.appendChild(card);
  const teardown = (): void => {
    document.removeEventListener("keydown", onKey);
    dock.remove();
    if (activeTeardown === teardown) activeTeardown = undefined;
  };
  const back = (): void => {
    teardown();
    options.onBack();
  };
  const confirm = (): void => {
    teardown();
    options.onConfirm();
  };
  const onKey = (event: KeyboardEvent): void => {
    if (event.key !== "Escape") return;
    // Back only: the map's own Escape (client-map-input.ts) would also cancel captures and marches.
    event.stopPropagation();
    back();
  };
  card.querySelector("[data-muster-order-confirm-back]")?.addEventListener("click", back);
  card.querySelector("[data-muster-order-confirm-go]")?.addEventListener("click", confirm);
  document.addEventListener("keydown", onKey);
  document.body.appendChild(dock);
  activeTeardown = teardown;
  card.querySelector<HTMLButtonElement>("[data-muster-order-confirm-go]")?.focus();
  return true;
};
