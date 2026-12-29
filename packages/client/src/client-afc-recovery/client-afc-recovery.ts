import { afcReplacementCost } from "@border-empires/shared";
import type { ClientState } from "../client-state/client-state.js";
import { pickAfcRecoverySite } from "../client-afc-landing-plan/client-afc-landing-plan.js";
import { jumpCameraToBattle } from "../client-battle-warnings/client-battle-warning-banner.js";
import { playerDisplayNameForOwnerFromState } from "../client-owner-name/client-owner-name.js";
import "./client-afc-recovery.css";

// A single page-owned timer, stopped as soon as the delivery UI closes.
let countdown: { timer: ReturnType<typeof setInterval>; root: HTMLElement; arrivesAt: number } | undefined;
function stopCountdown(): void {
  if (countdown) clearInterval(countdown.timer);
  countdown = undefined;
}
function syncCountdown(root: HTMLElement, arrivesAt: number): void {
  const update = (): void => {
    if (!root.isConnected) { stopCountdown(); return; }
    const label = root.querySelector("[data-afc-countdown]");
    if (label) label.textContent = `${Math.max(0, Math.ceil((arrivesAt - Date.now()) / 1000))}s`;
  };
  update();
  if (countdown?.root === root && countdown.arrivesAt === arrivesAt) return;
  stopCountdown();
  countdown = { root, arrivesAt, timer: setInterval(update, 1000) };
}

export interface AfcRecoveryUiDeps {
  state: ClientState;
  send: (payload: unknown) => boolean;
  rerender: () => void;
  placementOverlayEl: HTMLDivElement;
  placementLabelEl: HTMLDivElement;
}

const NO_SITE_TEXT = "No clear landing site is visible. Scout or clear owned land, or withdraw and redeploy.";

/** Whether any site can take the landing: looked up when the known land changed, and now and then for a capture hold or truce that ran out. */
const SITE_RECHECK_MS = 5_000;
const siteCache = new WeakMap<ClientState["tiles"], { revision: number; at: number; found: boolean }>();
const recoverySiteKnown = (state: ClientState): boolean => {
  const cached = siteCache.get(state.tiles);
  const now = Date.now();
  if (cached?.revision === state.tilesRevision && now - cached.at < SITE_RECHECK_MS) return cached.found;
  const found = pickAfcRecoverySite(state) !== undefined;
  siteCache.set(state.tiles, { revision: state.tilesRevision, at: now, found });
  return found;
};

export const recoveryPopupKey = (state: Pick<ClientState, "afcRecovery">): string =>
  `${state.afcRecovery?.requiredSince}:${state.afcRecovery?.cancellation ?? ""}`;

/** "Captured by House Kara · (10, 10)": what happened and where, with no advice. Undefined for a loss saved without a place. */
const lossLine = (state: ClientState): string | undefined => {
  const lost = state.afcRecovery?.lostAt;
  if (!lost) return undefined;
  const captor = playerDisplayNameForOwnerFromState(state, lost.captorId);
  return `${lost.captorId ? `Captured${captor ? ` by ${captor}` : ""}` : "Destroyed"} · (${lost.x}, ${lost.y})`;
};

export function renderAfcRecovery(deps: AfcRecoveryUiDeps): void {
  const { state } = deps;
  let root = document.getElementById("afc-recovery-ui");
  const recovery = state.afcRecovery;
  const required = recovery?.requiredSince !== undefined;
  // A House with no land at all gets "Your empire fell" + Redeploy instead (client-landing-wait.ts).
  if (!required || !state.me || !state.authSessionReady || state.needsSeasonJoin || state.houseLandless === true) {
    state.afcRecoveryPopupOpen = false;
    stopCountdown();
    root?.remove();
    return;
  }
  if (!root) {
    root = document.createElement("div");
    root.id = "afc-recovery-ui";
    document.body.append(root);
  }
  root.classList.toggle("afc-recovery-ui--modal", Boolean(state.afcRecoveryPopupOpen && !recovery.pending));
  const cost = afcReplacementCost();
  const pending = recovery.pending;
  const hudV2 = document.body.classList.contains("hud-v2");
  const buttonClass = hudV2 ? "v2s-btn" : "panel-btn";
  const loss = lossLine(state);
  // The gold button took a tap and only then said there was nowhere to land (fast playtest run 7, pt-predator).
  const siteKnown = !state.afcRecoveryPopupOpen || pending !== undefined || recoverySiteKnown(state);
  const renderKey = `${siteKnown}:${loss ?? ""}:${hudV2}:${recoveryPopupKey(state)}:${pending?.commandId ?? ""}:${state.afcRecoveryPopupOpen}:${cost}:${Math.floor(state.gold)}`;
  const unchanged = root.dataset.renderKey === renderKey;
  root.dataset.renderKey = renderKey;
  if (!pending) stopCountdown();
  if (!pending && unchanged) return;
  if (pending) {
    state.afcRecoveryPopupOpen = false;
    if (!unchanged) root.innerHTML = `<div class="afc-recovery-status ${buttonClass}" role="status">AFC inbound · <span data-afc-countdown></span> · (${pending.x}, ${pending.y})</div>`;
    syncCountdown(root, pending.arrivesAt);
    return;
  }
  if (!state.afcRecoveryPopupOpen) {
    const unaffordable = state.gold < cost;
    root.innerHTML = `<button class="afc-recovery-status afc-recovery-status-minimized ${buttonClass}" type="button" aria-label="Construction suspended. Review AFC recovery. Requires ${cost} coin${unaffordable ? ", insufficient coin" : ""}"><span>AFC offline</span><span class="${unaffordable ? "afc-recovery-cost-unaffordable" : ""}">Requires ${cost} coin</span></button>`;
    root.querySelector("button")?.addEventListener("click", () => { state.afcRecoveryPopupOpen = true; deps.rerender(); });
    return;
  }
  const affordable = state.gold >= cost;
  root.innerHTML = `<div class="afc-recovery-shade"></div>
    <section class="afc-recovery-modal" role="dialog" aria-modal="true" aria-labelledby="afc-recovery-title" tabindex="-1">
      <header class="afc-recovery-head">
        <div class="afc-recovery-kicker">House recovery · Fabrication offline</div>
        <h2 id="afc-recovery-title">Your last AFC has been lost</h2>
        ${loss ? `<div class="afc-recovery-loss"><span data-afc-loss></span><button data-afc-show class="${buttonClass}" type="button">Show on map</button></div>` : ""}
      </header>
      <div class="afc-recovery-body">
        <p class="afc-recovery-lead">Call down a new AFC to continue construction.</p>
        <p>Until it lands, your AFC provides no coin or manpower. Your surviving forces and other holdings remain operational.</p>
        <p data-afc-cancellation class="afc-recovery-cancellation"></p>
        <div class="afc-recovery-quote">
          <div><span>Replacement cost</span><strong>${cost} coin</strong></div>
          <div><span>Delivery time</span><strong>60 seconds</strong></div>
        </div>
        ${siteKnown ? "" : `<p data-afc-no-site class="afc-recovery-cancellation">${NO_SITE_TEXT}</p>`}
        ${affordable ? "" : `<p class="afc-recovery-cancellation">Requires ${cost} coin. Earn income from surviving holdings, continue fighting, or withdraw and redeploy.</p>`}
      </div>
      <footer class="afc-recovery-footer">
        <div class="afc-recovery-actions">
          <button data-afc-choose class="${buttonClass}${hudV2 ? " v2s-btn-primary" : ""}" type="button" ${affordable && siteKnown ? "" : "disabled"}>Choose landing site</button>
          <button data-afc-fight class="${buttonClass}" type="button">Continue fighting</button>
          <button data-afc-withdraw class="${buttonClass}${hudV2 ? " v2s-btn-ghost" : ""}" type="button">Withdraw and redeploy</button>
        </div>
        <div data-afc-withdraw-confirm hidden>
          <p>Withdraw from all your territory, leaving buildings behind. Your treasury and fielded manpower reset to the opening package. House knowledge is retained. You receive a fresh landing elsewhere.</p>
          <button data-afc-confirm class="${buttonClass}${hudV2 ? " v2s-btn-danger" : ""}" type="button">Confirm withdrawal and redeploy</button>
        </div>
      </footer>
    </section>`;
  const modal = root.querySelector<HTMLElement>("[role=dialog]");
  modal?.focus();
  modal?.addEventListener("keydown", event => {
    event.stopPropagation();
    if (event.key === "Escape") {
      state.afcRecoveryDismissedKey = recoveryPopupKey(state);
      state.afcRecoveryPopupOpen = false;
      deps.rerender();
    }
    if (event.key !== "Tab") return;
    const buttons = Array.from(modal.querySelectorAll<HTMLButtonElement>("button:not(:disabled)")).filter(button => !button.closest("[hidden]"));
    const first = buttons[0];
    const last = buttons.at(-1);
    if (event.shiftKey && (document.activeElement === first || document.activeElement === modal)) { event.preventDefault(); last?.focus(); }
    if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
  });
  const cancellation = root.querySelector("[data-afc-cancellation]");
  if (cancellation) cancellation.textContent = recovery.cancellation ?? "";
  const lossEl = root.querySelector("[data-afc-loss]");
  if (lossEl) lossEl.textContent = loss ?? "";
  const dismiss = (): void => {
    state.afcRecoveryDismissedKey = recoveryPopupKey(state);
    state.afcRecoveryPopupOpen = false;
  };
  root.querySelector("[data-afc-show]")?.addEventListener("click", () => {
    const lost = state.afcRecovery?.lostAt;
    if (!lost) return;
    dismiss();
    jumpCameraToBattle(state, lost.x, lost.y);
    deps.rerender();
  });
  root.querySelector("[data-afc-choose]")?.addEventListener("click", () => {
    const picked = pickAfcRecoverySite(state);
    const site = picked?.tile;
    if (!site) {
      if (cancellation) cancellation.textContent = NO_SITE_TEXT;
      return;
    }
    dismiss();
    state.buildingPlacement = { active: true, structureType: "AFC", x: site.x, y: site.y };
    deps.placementOverlayEl.style.display = "flex";
    deps.placementLabelEl.textContent = `Call down AFC · ${cost} coin${picked.warning ? ` · ⚠ ${picked.warning}` : ""} · choose a tile, then confirm`;
    deps.rerender();
  });
  root.querySelector("[data-afc-fight]")?.addEventListener("click", () => { dismiss(); deps.rerender(); });
  root.querySelector("[data-afc-withdraw]")?.addEventListener("click", () => {
    const confirm = root?.querySelector<HTMLElement>("[data-afc-withdraw-confirm]");
    if (confirm) confirm.hidden = false;
  });
  root.querySelector("[data-afc-confirm]")?.addEventListener("click", () => {
    if (deps.send({ type: "WITHDRAW_AND_REDEPLOY" })) { dismiss(); deps.rerender(); }
  });
}
