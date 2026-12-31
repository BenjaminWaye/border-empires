import { afcSynergiesFor } from "@border-empires/shared";
import { rememberAfcFormInputs } from "./client-afc-form-inputs.js";
import { renderAfcActions, bindAfcActions, handleAfcActionClick, type AfcActionState, type AfcActionDependencies } from "./client-afc-actions.js";
import type { ClientState } from "../client-state/client-state.js";
import type { DomainInfo } from "../client-types.js";
import { formatDomainBenefitSummary, formatDomainCost } from "../client-tech-html/client-tech-html.js";
import { readyAfcUpgradeCount } from "../client-afc-upgrade-ready/client-afc-upgrade-ready.js";
import "./client-afc-upgrades.css";

import { scoutChargeStatus } from "../client-scout-drone/client-scout-drone-charge-status.js";

type UpgradeState = AfcActionState & Pick<ClientState, "me" | "domainCatalog" | "domainIds" | "domainChoices" | "techIds" |
  "domainUiSelectedId" | "domainDetailOpen" | "gold" | "strategicResources" | "pendingDomainUnlockId" | "chosenTrickleResource" | "techCatalog" | "joinSeasonId" | "scoutDroneCharges">;
interface UpgradeView { selectedId: string; expanded: boolean; identity: string; html?: string }
const views = new WeakMap<HTMLElement, UpgradeView>();
const escape = (value: string): string => value.replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]!);
const playStyles: Record<string, string> = { vanguard: "Vanguard · Conquest", bastion: "Bastion · Defense", dominion: "Dominion · Expansion", exchequer: "Exchequer · Core economy", oracle: "Oracle · Aether intelligence", chancery: "Chancery · Diplomacy" };
const roman = (tier: number): string => ["I", "II", "III", "IV", "V"][tier - 1] ?? String(tier);

function currentTier(state: UpgradeState): number | undefined {
  const chosenTiers = new Set(state.domainCatalog.filter(upgrade => state.domainIds.includes(upgrade.id)).map(upgrade => upgrade.tier));
  const remaining = state.domainCatalog.filter(upgrade => !chosenTiers.has(upgrade.tier));
  const open = remaining.filter(upgrade => state.domainChoices.includes(upgrade.id));
  const candidates = open.length ? open : remaining;
  return candidates.length ? Math.min(...candidates.map(upgrade => upgrade.tier)) : undefined;
}

const upgradeTiers = (state: UpgradeState): number[] =>
  [...new Set(state.domainCatalog.map(upgrade => upgrade.tier))].sort((a, b) => a - b);

function canInstall(state: UpgradeState, upgrade: DomainInfo): boolean {
  return readyAfcUpgradeCount({ ...state, domainChoices: [upgrade.id] }) > 0 &&
    state.domainChoices.includes(upgrade.id);
}

/** "Works with" lines: whether the linked pick is installed, lost to another choice, or still open. */
function synergyLines(state: UpgradeState, upgrade: DomainInfo): string {
  return afcSynergiesFor(upgrade.id).map(link => {
    const partner = state.domainCatalog.find(candidate => candidate.id === link.withId);
    if (!partner) return "";
    const other = state.domainCatalog.find(candidate => candidate.tier === partner.tier && candidate.id !== partner.id && state.domainIds.includes(candidate.id));
    const status = state.domainIds.includes(partner.id) ? "✓ you have it" : other ? `you picked ${other.name} instead` : "not chosen yet";
    return `<p class="afc-upgrade-synergy">Works with ${escape(partner.name)} (Tier ${roman(partner.tier)}): ${escape(link.text)} <span>${escape(status)}</span></p>`;
  }).join("");
}

function detail(state: UpgradeState, upgrade: DomainInfo, id: string): string {
  const owned = state.domainIds.includes(upgrade.id);
  const pending = state.pendingDomainUnlockId === upgrade.id;
  const sameTier = state.domainCatalog.find(candidate => candidate.tier === upgrade.tier && state.domainIds.includes(candidate.id));
  const available = canInstall(state, upgrade);
  const reason = sameTier ? `Upgrade ${roman(upgrade.tier)} is installed: ${sameTier.name}.`
    : !state.domainChoices.includes(upgrade.id) ? "Complete earlier upgrade tiers to reach this choice."
    : upgrade.requiresTechId && !state.techIds.includes(upgrade.requiresTechId)
      ? `Requires ${state.techCatalog.find(tech => tech.id === upgrade.requiresTechId)?.name ?? upgrade.requiresTechId}.`
      : state.afcUpgradeInstallAllowed === false ? "An active owned AFC is required to install an upgrade."
      : state.pendingDomainUnlockId ? "Confirming the current installation..."
      : !available && !pending ? "The listed resources are not yet available." : "";
  const resourceChoice = owned && typeof upgrade.effects?.chosenResourceSlotGrant === "number" && state.chosenTrickleResource
    ? `<p>Installed allocation: ${escape(state.chosenTrickleResource)}.</p>` : "";
  return `<section class="afc-upgrade-detail" id="${escape(id)}">
    <h3>${escape(upgrade.name)}</h3>
    <p class="afc-upgrade-benefit">${escape(formatDomainBenefitSummary(upgrade))}</p>
    <p>${escape(upgrade.description)}</p>${resourceChoice}${synergyLines(state, upgrade)}
    ${state.afcInstallationPreviews?.[upgrade.id] ? `<p class="afc-upgrade-preview">${escape(state.afcInstallationPreviews[upgrade.id] ?? "")} Holdings are checked again when installed.</p>` : ""}
    <p class="afc-upgrade-price">${escape(formatDomainCost(upgrade))}</p>
    ${reason ? `<p class="afc-upgrade-reason">${escape(reason)}</p>` : ""}
    <button type="button" class="panel-btn afc-upgrade-install" data-domain-unlock="${escape(upgrade.id)}"
      ${!available || state.pendingDomainUnlockId ? "disabled" : ""}>${owned ? "Installed" : pending ? "Installing…" : "Install upgrade"}</button>
    <p class="afc-upgrade-consequence">One choice per tier. Installing closes the other choices at this tier for this campaign.</p>
  </section>`;
}

/**
 * The tiers still ahead, to read and plan by: a pick is permanent, and choosing one without seeing what comes after
 * was "planning blind" (fast playtest run 3, pt-techtree). Nothing here can be installed.
 */
function laterTiersHtml(state: UpgradeState, tiers: readonly number[], after: number): string {
  const later = tiers.filter(tier => tier >= after);
  if (!later.length) return "";
  return `<section class="afc-upgrade-later" aria-label="Later upgrades">
    <h3>Later upgrades</h3>
    ${later.map(tier => {
      const choices = state.domainCatalog.filter(upgrade => upgrade.tier === tier);
      return `<details data-afc-upgrade-later="${tier}"><summary>Upgrade ${roman(tier)} · ${choices.length} choices</summary>
        <ul>${choices.map(upgrade => `<li><strong>${escape(upgrade.name)}</strong><p>${escape(formatDomainBenefitSummary(upgrade))}</p></li>`).join("")}</ul></details>`;
    }).join("")}
  </section>`;
}

export function renderAfcUpgradesHtml(state: UpgradeState, view: UpgradeView, prefix: string): string {
  const tiers = upgradeTiers(state);
  const count = readyAfcUpgradeCount(state);
  const chosen = state.domainCatalog.filter(upgrade => state.domainIds.includes(upgrade.id)).sort((a, b) => a.tier - b.tier);
  const tier = currentTier(state);
  const options = state.domainCatalog.filter(upgrade => upgrade.tier === tier && state.domainChoices.includes(upgrade.id));
  const complete = tiers.length > 0 && tier === undefined;
  const progress = tiers.length ? `${chosen.length} of ${tiers.length} upgrades installed` : "Loading upgrade choices";
  return `<section class="afc-upgrades" aria-label="AFC upgrades">
    <div class="afc-upgrade-summary">
      <p role="status"${complete ? ' data-afc-upgrade-complete tabindex="-1"' : ""}>${complete ? '<span class="afc-upgrade-check" aria-hidden="true"></span>' : ""}${progress}</p>
      ${tier !== undefined ? `<span class="afc-upgrade-ready-count" role="status">${count ? `${count} ready` : "None ready"}</span>` : ""}
      <span class="afc-scout-charges"></span>
    </div>
    ${chosen.length ? `<section class="afc-upgrade-history" aria-label="Installed upgrades">
      ${complete ? "" : "<h3>Installed upgrades</h3>"}
      <ol>${chosen.map(upgrade => `<li data-afc-upgrade-installed="${escape(upgrade.id)}"><span class="afc-upgrade-history-tier">Tier ${roman(upgrade.tier)}</span>
        <div><strong>${escape(upgrade.name)}</strong><p>${escape(formatDomainBenefitSummary(upgrade))}${typeof upgrade.effects?.chosenResourceSlotGrant === "number" && state.chosenTrickleResource ? ` · ${escape(state.chosenTrickleResource)}` : ""}</p></div></li>`).join("")}</ol>
    </section>` : ""}
    ${renderAfcActions(state)}
    ${tier !== undefined ? `<div class="afc-upgrade-current" aria-live="polite" aria-atomic="true">
      <h3 tabindex="-1" data-afc-upgrade-current-tier="${tier}">${options.length ? `Upgrade ${roman(tier)} · Choose one` : `Next: Upgrade ${roman(tier)}`}</h3>
      ${options.length ? "" : "<p>Continue progressing your Manifest to unlock your next upgrade choice.</p>"}
    </div>` : ""}
    ${options.length ? `<div class="afc-upgrade-options">${options.map(upgrade => {
      const expanded = view.expanded && view.selectedId === upgrade.id;
      const owned = state.domainIds.includes(upgrade.id);
      const detailId = `${prefix}-${upgrade.id}`;
      return `<div class="afc-upgrade-option ${expanded ? "is-expanded" : ""}">
        <button type="button" class="afc-upgrade-card" data-afc-upgrade-card="${escape(upgrade.id)}"
          aria-expanded="${expanded}" aria-controls="${escape(detailId)}">
          ${upgrade.branch ? `<span class="afc-upgrade-kicker">${escape(playStyles[upgrade.branch] ?? upgrade.branch)} · ${upgrade.category === "active" ? "Active ability" : upgrade.category === "installation" ? "On installation" : "Ongoing"}</span>` : ""}
          <span class="afc-upgrade-card-top"><strong>${escape(upgrade.name)}</strong><span>${owned ? "✓ Installed" : expanded ? "−" : "+"}</span></span>
          <span>${escape(formatDomainBenefitSummary(upgrade))}</span>
        </button>${expanded ? detail(state, upgrade, detailId) : ""}
      </div>`;
    }).join("")}</div>` : ""}
    ${tier !== undefined ? laterTiersHtml(state, tiers, options.length ? tier + 1 : tier) : ""}
  </section>`;
}

const writeScoutCharges = (root: HTMLElement, state: UpgradeState): void => {
  const charges = root.querySelector(".afc-scout-charges");
  const text = `Scout drone · ${scoutChargeStatus(state, Date.now())}`;
  if (charges && charges.textContent !== text) charges.textContent = text;
};

/** How often the scout line's refill clock is rewritten between HUD renders. */
export const AFC_SCOUT_TICK_MS = 15_000;
const scoutTickers = new WeakMap<HTMLElement, { state: UpgradeState; timer: ReturnType<typeof setInterval> }>();

/**
 * The scout line keeps its own clock: it was written only when the HUD re-rendered, so in a quiet minute
 * "+1 in 4h 00m" stood still (first-15 r4, pt-optimiser). One ticker per panel, stopped once the panel leaves the page.
 */
const startScoutChargeTicker = (root: HTMLElement, state: UpgradeState): void => {
  const running = scoutTickers.get(root);
  if (running) {
    running.state = state;
    return;
  }
  const entry = {
    state,
    timer: setInterval(() => {
      if (!root.isConnected) {
        clearInterval(entry.timer);
        scoutTickers.delete(root);
        return;
      }
      writeScoutCharges(root, entry.state);
    }, AFC_SCOUT_TICK_MS)
  };
  scoutTickers.set(root, entry);
};

/** Single-level inline details; no tab-within-tab or modal. */
export function renderAfcUpgradePanels(
  state: UpgradeState, root: HTMLElement, install: (id: string) => void, actions?: AfcActionDependencies
): void {
  state.domainDetailOpen = false;
  const identity = `${state.me}/${state.joinSeasonId}/${currentTier(state) ?? "complete"}`;
  const remembered = views.get(root);
  const view = remembered?.identity === identity
    ? remembered : { selectedId: "", expanded: false, identity };
  // HUD renders before INIT. Do not remember an empty catalogue's provisional tier.
  if (state.domainCatalog.length) views.set(root, view);
  else views.delete(root);
  const repaintPage = (): void => {
    const html = renderAfcUpgradesHtml(state, view, "afc-upgrade-0");
    // Routine HUD ticks must not interrupt touch scrolling or keyboard focus.
    if (view.html === html && root.firstElementChild) return;
    const scrollTop = root.scrollTop;
    const focused = root.contains(document.activeElement) ? document.activeElement as HTMLElement : null;
    const focusSelector = focused?.hasAttribute("data-afc-upgrade-current-tier") ? "[data-afc-upgrade-current-tier]"
      : focused?.hasAttribute("data-afc-upgrade-complete") ? "[data-afc-upgrade-complete]"
      : focused?.dataset.domainUnlock ? `[data-domain-unlock="${CSS.escape(focused.dataset.domainUnlock)}"]`
      : focused?.dataset.afcUpgradeCard ? `[data-afc-upgrade-card="${CSS.escape(focused.dataset.afcUpgradeCard)}"]` : "";
    const restoreFormInputs = rememberAfcFormInputs(root);
    const openLater = Array.from(root.querySelectorAll<HTMLDetailsElement>("[data-afc-upgrade-later][open]"), el => el.dataset.afcUpgradeLater);
    root.innerHTML = html;
    root.querySelectorAll<HTMLDetailsElement>("[data-afc-upgrade-later]").forEach(el => { el.open = openLater.includes(el.dataset.afcUpgradeLater); });
    restoreFormInputs();
    view.html = html;
    root.scrollTop = scrollTop;
    if (focusSelector) {
      let control = root.querySelector<HTMLElement>(focusSelector);
      if (control instanceof HTMLButtonElement && control.disabled) {
        control = control.closest(".afc-upgrade-option")?.querySelector<HTMLElement>("[data-afc-upgrade-card]") ?? null;
      }
      if (control) control.focus({ preventScroll: true });
      else root.querySelector<HTMLElement>("[data-afc-upgrade-current-tier], [data-afc-upgrade-complete]")?.focus();
    }
  };
  // The scout line's clock is written as text, so it never rebuilds the page (review 2026-11-21).
  const repaint = (): void => {
    repaintPage();
    writeScoutCharges(root, state);
  };
  repaint();
  startScoutChargeTicker(root, state);
  if (actions) bindAfcActions(root, actions);
  root.onclick = event => {
    const target = event.target as HTMLElement;
    if (actions && handleAfcActionClick(target, actions)) return;
    const button = target.closest<HTMLButtonElement>("[data-afc-upgrade-card]");
    if (button?.dataset.afcUpgradeCard) {
      const id = button.dataset.afcUpgradeCard;
      view.expanded = view.selectedId !== id || !view.expanded;
      view.selectedId = id; state.domainUiSelectedId = id;
      repaint(); root.querySelector<HTMLButtonElement>(`[data-afc-upgrade-card="${CSS.escape(id)}"]`)?.focus({ preventScroll: true });
      return;
    }
    const action = target.closest<HTMLButtonElement>("[data-domain-unlock]");
    if (action?.dataset.domainUnlock && !action.disabled) install(action.dataset.domainUnlock);
  };
  root.onkeydown = event => {
    if (event.key !== "Escape" || !view.expanded) return;
    event.stopPropagation(); event.preventDefault();
    view.expanded = false;
    repaint();
    root.querySelector<HTMLButtonElement>(`[data-afc-upgrade-card="${CSS.escape(view.selectedId)}"]`)?.focus({ preventScroll: true });
  };
}
