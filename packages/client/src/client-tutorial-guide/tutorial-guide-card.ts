// The guide's one piece of chrome: a small card in the bottom-left corner
// (the slot the New empire checklist bubble uses for older accounts, above
// the Center/AFC button). It never blocks the map: the root ignores pointer
// events and only the card's own buttons take clicks, there is no scrim, and
// it collapses to a small round launcher with a remaining-steps badge.
//
// It shows exactly one step at a time: chapter, what to do, one line of why,
// progress, and the step's actions -- "Show me" (centre the camera on the
// step's map target), "Skip" (this step) and, on the final step, "Finish". A
// compact "Skip guide" button in the same row ends the guide for the rest of the season (Settings can
// restart it; every season starts it again).

import { settleFreshPopup } from "../client-fresh-popup/client-fresh-popup.js";
import type { GuideLookForIcon, GuideView } from "./tutorial-guide-steps.js";
import { GUIDE_PATH_TITLE, type GuidePath } from "./tutorial-guide-paths.js";
import { resourceIconHtml } from "../client-resource-icons/client-resource-icons.js";
import { ONBOARDING_CORNER_BOTTOM_PX } from "../client-onboarding-checklist/client-onboarding-corner-position.js";

const ROOT_ID = "tutorial-guide-root";
const RAISED_CLASS = "tg-raised";
/** Set while any panel or screen is open: the minimised "?" launcher then stays off it (see styles). */
const OVER_UI_CLASS = "tg-over-ui";

export type GuideCardHandlers = {
  onShowMe: () => void;
  onSkip: () => void;
  onFinish: () => void;
  onHide: () => void;
  onToggle: () => void;
  /** The choice card's buttons: start First battle or Grow your town. */
  onChoosePath: (path: GuidePath) => void;
};

type StepView = Extract<GuideView, { kind: "step" }>;

const LOOK_FOR_LABEL: Record<GuideLookForIcon, string> = { FOOD: "Grain", FISH: "Fish" };

/** "Look for [grain] Grain [fish] Fish": the same resource art the map and menus use, so the player knows what to spot. */
const lookForHtml = (icons: ReadonlyArray<GuideLookForIcon> | undefined): string =>
  icons && icons.length > 0
    ? `<div class="tg-lookfor">Look for ${icons.map((icon) => `<span class="tg-lookfor-item"><span aria-hidden="true">${resourceIconHtml(icon)}</span>${LOOK_FOR_LABEL[icon]}</span>`).join("")}</div>`
    : "";

const escapeHtml = (value: string): string =>
  value.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char] ?? char);

export const removeGuideCard = (): void => {
  if (typeof document === "undefined") return;
  document.getElementById(ROOT_ID)?.remove();
};

type GuideChoice = NonNullable<StepView["choice"]>;

/** "+5 steps": the guide's total grows by this when the path is picked, so the change is announced, not a surprise. */
const pathButtonHtml = (path: GuidePath, primary: boolean, adds: number): string =>
  `<button type="button" class="tg-btn${primary ? " tg-btn-primary" : ""}" data-guide-action="path-${path}">${GUIDE_PATH_TITLE[path]} <span class="tg-path-steps">+${adds} steps</span></button>`;

/** The choice card's two buttons, the suggested path first (Grow your town when no camp is in reach). */
const choiceActionsHtml = (choice: GuideChoice): string => {
  const other: GuidePath = choice.recommended === "battle" ? "grow" : "battle";
  return pathButtonHtml(choice.recommended, true, choice.adds[choice.recommended]) + pathButtonHtml(other, false, choice.adds[other]);
};

const stepActionsHtml = (view: StepView): string =>
  [
    view.highlightTiles.length > 0 ? `<button type="button" class="tg-btn tg-btn-primary" data-guide-action="show-me">Show me</button>` : "",
    view.step.acknowledge
      ? `<button type="button" class="tg-btn tg-btn-primary" data-guide-action="finish">Finish</button>`
      : `<button type="button" class="tg-btn" data-guide-action="skip">Skip</button>`
  ].join("");

export const guideCardHtml = (view: StepView, expanded: boolean): string => {
  const remaining = view.totalCount - view.completedCount;
  const progressPct = Math.round((view.completedCount / view.totalCount) * 100);
  const actions = view.choice ? choiceActionsHtml(view.choice) : stepActionsHtml(view);
  return `
    <section class="tg-card" ${expanded ? "" : "hidden"} aria-label="Guide">
      <div class="tg-head">
        <span class="tg-chapter">Guide · ${escapeHtml(view.chapterTitle)}</span>
        <button type="button" class="tg-collapse" data-guide-action="toggle" aria-label="Minimise guide">&#8211;</button>
      </div>
      ${view.note ? `<div class="tg-note">${escapeHtml(view.note)}</div>` : ""}
      <div class="tg-title${view.waiting ? " tg-title-waiting" : ""}">${escapeHtml(view.title)}</div>
      ${view.waiting ? "" : `<div class="tg-why">${escapeHtml(view.why)}</div>`}
      ${lookForHtml(view.lookFor)}
      ${view.laterChapterTitles.length > 0 ? `<div class="tg-later">${view.step.acknowledge ? "The guide returns for" : "Later"}: ${escapeHtml(view.laterChapterTitles.join(", "))}</div>` : ""}
      <div class="tg-progress-row">
        <div class="tg-progress" role="progressbar" aria-valuemin="0" aria-valuemax="${view.totalCount}" aria-valuenow="${view.completedCount}"><span style="width:${progressPct}%"></span></div>
        <span class="tg-count">${view.completedCount}/${view.totalCount}</span>
      </div>
      <div class="tg-actions">${actions}<button type="button" class="tg-btn tg-skip-guide" data-guide-action="hide">Skip guide</button></div>
    </section>
    ${launcherHtml(view, expanded, remaining)}`;
};

/**
 * The folded card's "?" button. Its badge counts steps the player can do now: when every step left is
 * waiting (after Finish, on a first contact), it shows none. First-15 playtest 2026-11-28: after Finish
 * the launcher still read "4 steps left", as if Finish had not taken.
 */
const launcherHtml = (view: StepView, expanded: boolean, remaining: number): string => {
  const label = view.waiting ? "Open guide (waiting for what comes next)" : `Open guide (${view.completedCount} of ${view.totalCount} done, ${remaining} left)`;
  // The same "done/total" as the card's progress bar: a bare steps-left count ("12") beside the bar's "10/22" read
  // as a mismatch (first-15 playtest round 2).
  const badge = view.waiting ? "" : `<span class="tg-badge">${view.completedCount}/${view.totalCount}</span>`;
  return `<button type="button" class="tg-launcher" data-guide-action="toggle" ${expanded ? "hidden" : ""} aria-label="${label}">
      <span aria-hidden="true">?</span>${badge}
    </button>`;
};

/**
 * The card when the guide ends: a short "Guide complete" acknowledgement that
 * closes itself (renderGuideCompleteCard) or on its Close button. The guide
 * only ends once every step is done: Finish with Contest / Diplomacy still
 * waiting folds the guide until first contact instead (tutorial-guide.ts).
 */
export const guideCompleteCardHtml = (stepCount: number, offer?: GuidePath): string => `
    <section class="tg-card tg-card-complete" role="status" aria-label="Guide complete">
      <div class="tg-head"><span class="tg-chapter">Guide complete</span></div>
      <div class="tg-title"><span class="tg-check" aria-hidden="true">&#10003;</span> You know the basics</div>
      <div class="tg-why">Every step done. Restart the guide from Settings.</div>
      <div class="tg-progress-row">
        <div class="tg-progress" role="progressbar" aria-valuemin="0" aria-valuemax="${stepCount}" aria-valuenow="${stepCount}"><span style="width:100%"></span></div>
        <span class="tg-count">${stepCount}/${stepCount}</span>
      </div>
      <div class="tg-actions"><button type="button" class="tg-btn tg-btn-primary" data-guide-complete-close>Close</button>${
        offer ? `<button type="button" class="tg-btn" data-guide-complete-path="${offer}">Try ${GUIDE_PATH_TITLE[offer]}</button>` : ""
      }</div>
    </section>`;

const COMPLETE_CARD_MS = 8_000;

/** Replaces the card with the completion acknowledgement; it removes itself after a few seconds. */
export const renderGuideCompleteCard = (stepCount: number, offer?: { path: GuidePath; onTry: (path: GuidePath) => void }): void => {
  if (typeof document === "undefined") return;
  injectStyles();
  document.getElementById(ROOT_ID)?.remove();
  const root = document.createElement("div");
  root.id = ROOT_ID;
  root.className = "onb-root";
  root.style.setProperty("--tg-bottom", `${ONBOARDING_CORNER_BOTTOM_PX}px`);
  root.innerHTML = guideCompleteCardHtml(stepCount, offer?.path);
  document.body.appendChild(root);
  settleFreshPopup(root);
  const close = (): void => {
    if (root.isConnected) root.remove();
  };
  root.querySelector("[data-guide-complete-close]")?.addEventListener("click", close);
  // The other ending stays open after this one: starting it replaces this card with the guide's.
  root.querySelector("[data-guide-complete-path]")?.addEventListener("click", () => {
    close();
    if (offer) offer.onTry(offer.path);
  });
  setTimeout(close, COMPLETE_CARD_MS);
};

/** The open card's box in CSS pixels, or undefined while it is folded, hidden or not laid out. */
export const guideCardRect = (): { left: number; top: number; right: number; bottom: number } | undefined => {
  if (typeof document === "undefined") return undefined;
  const card = document.querySelector<HTMLElement>(`#${ROOT_ID} .tg-card:not([hidden])`);
  const rect = card?.getBoundingClientRect();
  return rect && rect.width > 0 && rect.height > 0 ? { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom } : undefined;
};

/**
 * Lifts the card above an open side panel (Manpower, Manifests, the House Charges cards on their step) or one of
 * the new HUD's screens (it is shown on its Manifest and Diplomacy screens), so the step that sent the player there stays in view
 * while they do it. Called every frame; a class toggle is cheap.
 */
export const syncGuideCardLayer = (raised: boolean, overManpower = false, overUi = raised, overCharges = false): void => {
  if (typeof document === "undefined") return;
  const root = document.getElementById(ROOT_ID);
  root?.classList.toggle(RAISED_CLASS, raised);
  root?.classList.toggle("tg-over-manpower", overManpower);
  root?.classList.toggle(OVER_UI_CLASS, overUi);
  root?.classList.toggle("tg-over-charges", overCharges);
};

/** Skip guide's second tap. */
export const END_GUIDE_CONFIRM = "End guide?";
const END_GUIDE_SETTLE_MS = 700;
const END_GUIDE_LAPSE_MS = 20_000;

/** Re-renders the card (cheap; callers only call it when the view's signature changes). */
export const renderGuideCard = (view: StepView, expanded: boolean, handlers: GuideCardHandlers): void => {
  if (typeof document === "undefined") return;
  injectStyles();
  let root = document.getElementById(ROOT_ID);
  if (!root) {
    root = document.createElement("div");
    root.id = ROOT_ID;
    // Shares the checklist bubble's class so HUD v2's rules for that corner
    // apply to it too: lifted above the bottom-left minimap
    // (client-hud-v2.css) and hidden behind full-screen v2 views
    // (client-hud-v2-screens.css). The id-scoped rules below still win otherwise.
    root.className = "onb-root";
    document.body.appendChild(root);
    settleFreshPopup(root);
    root.addEventListener("click", (ev) => {
      const button = (ev.target as Element | null)?.closest<HTMLElement>("[data-guide-action]");
      const action = button?.getAttribute("data-guide-action");
      if (action === "show-me") handlers.onShowMe();
      else if (action === "skip") handlers.onSkip();
      else if (action === "finish") handlers.onFinish();
      else if (action === "hide" && button) {
        // It ends the guide for the season, beside a Skip that only passes one step: it takes a second tap.
        // A double tap is one tap, and the question lapses.
        const asked = Date.now() - Number(button.dataset.guideAskedAt ?? 0);
        if (asked < END_GUIDE_SETTLE_MS) return;
        if (asked < END_GUIDE_LAPSE_MS) return handlers.onHide();
        const label = button.textContent;
        button.dataset.guideAskedAt = String(Date.now());
        button.textContent = END_GUIDE_CONFIRM;
        setTimeout(() => { button.textContent = label; }, END_GUIDE_LAPSE_MS);
      }
      else if (action === "toggle") handlers.onToggle();
      else if (action === "path-battle") handlers.onChoosePath("battle");
      else if (action === "path-grow") handlers.onChoosePath("grow");
    });
  }
  root.style.setProperty("--tg-bottom", `${ONBOARDING_CORNER_BOTTOM_PX}px`);
  root.innerHTML = guideCardHtml(view, expanded);
};

const STYLE_ID = "tutorial-guide-card-styles";
const injectStyles = (): void => {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement("style");
  style.id = STYLE_ID;
  style.textContent = styles;
  document.head.appendChild(style);
};

const styles = `
#${ROOT_ID} { position: fixed; left: 16px; bottom: var(--tg-bottom, 190px); z-index: 23; pointer-events: none; }
#${ROOT_ID} .tg-card, #${ROOT_ID} .tg-launcher { pointer-events: auto; }
/* Above the side panel (25, or 47 over a HUD v2 screen) and HUD v2 screens (44); below Settings (49) and info cards (71+). */
#${ROOT_ID}.${RAISED_CLASS} { z-index: 48; }
/* An alert is up: the card can't paint under it (tutorial-guide-alert-yield.ts), so it steps aside until it closes. */
#${ROOT_ID}.tg-yield-alert > * { visibility: hidden !important; pointer-events: none !important; }
/* HUD v2 frame screens hide the corner bubble (.onb-root); the guide stays on the two its steps send the player into. */
body.hud-v2-screen-manifest #${ROOT_ID}, body.hud-v2-screen-diplomacy #${ROOT_ID} { display: block !important; }
body.hud-v2-compact #${ROOT_ID}.tg-over-manpower { display: block !important; }
#${ROOT_ID} [hidden] { display: none !important; }
/* The mirrored spot on the right edge, used while the usual one would cover the step's target or a notification (tutorial-guide-placement.ts). */
#${ROOT_ID}.tg-side-end { left: auto !important; right: 16px; }
body.hud-v2-compact #${ROOT_ID}.tg-side-end { right: calc(var(--v2c-safe-right, 0px) + 6px); }
/* Minimised, the guide is just its "?" launcher; over a panel or screen that sat on their Back buttons and headings (playtest day 1). The map brings it back. */
#${ROOT_ID}.${OVER_UI_CLASS} .tg-launcher { display: none !important; }
.tg-card {
  width: min(270px, calc(100vw - 32px)); padding: 10px 12px; border-radius: 12px;
  border: 1px solid rgba(126, 224, 138, 0.32); background: rgba(14, 10, 6, 0.94);
  box-shadow: 0 14px 36px rgba(0,0,0,0.42); color: #fbf3e6;
}
.tg-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 4px; }
.tg-chapter { font-size: 11px; font-weight: 700; letter-spacing: 0.02em; color: #a7f3b0; }
.tg-collapse { appearance: none; border: 0; background: transparent; color: rgba(240,224,200,0.7); font-size: 16px; line-height: 1; cursor: pointer; padding: 0 2px; }
.tg-title { font-size: 13.5px; font-weight: 800; line-height: 1.3; }
.tg-title-waiting { font-weight: 600; color: #d6ac6a; }
.tg-why { margin-top: 3px; font-size: 12px; line-height: 1.35; color: rgba(240,224,200,0.75); }
.tg-lookfor { margin-top: 6px; display: flex; align-items: center; flex-wrap: wrap; gap: 4px 10px; font-size: 12px; color: rgba(240,224,200,0.75); }
.tg-lookfor-item { display: inline-flex; align-items: center; gap: 4px; font-weight: 700; color: #fbf3e6; }
.tg-lookfor .resource-icon-img { width: 22px; height: 22px; object-fit: contain; }
.tg-note { margin-bottom: 4px; font-size: 11px; color: #d6ac6a; }
.tg-later { margin-top: 5px; font-size: 11px; color: #d6ac6a; }
.tg-progress-row { margin-top: 8px; display: flex; align-items: center; gap: 8px; }
.tg-progress { flex: 1; height: 4px; border-radius: 999px; background: rgba(126,224,138,0.15); overflow: hidden; }
.tg-count { font-size: 11px; font-weight: 700; color: #a7f3b0; font-variant-numeric: tabular-nums; }
.tg-check { color: #7ee08a; }
.tg-progress span { display: block; height: 100%; background: #7ee08a; }
.tg-actions { margin-top: 8px; display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.tg-btn { appearance: none; border-radius: 8px; border: 1px solid rgba(126,224,138,0.35); background: transparent; color: #eafff0; font-size: 12px; font-weight: 700; padding: 5px 10px; cursor: pointer; }
.tg-btn-primary { background: rgba(126,224,138,0.18); }
.tg-path-steps { font-weight: 500; opacity: 0.75; }
.tg-skip-guide { margin-left: auto; padding: 4px 8px; font-size: 11px; border-color: rgba(240,224,200,0.4); color: #fbf3e6; }
/* A phone on its side has no room for the foot strip, and the card lay on the first charge: it steps aside. */
@media (orientation: landscape) {
  body.hud-v2-compact #${ROOT_ID}.tg-over-charges { display: none !important; }
}
/* Over the desktop House Charges cards the card lay on the first one: it becomes a slim strip at the foot, and the cards end above it. */
@media (min-width: 901px) {
  body:not(.hud-v2-compact) #${ROOT_ID}.tg-over-charges { left: 50% !important; right: auto; bottom: 12px !important; transform: translateX(-50%); }
  body:not(.hud-v2-compact) #${ROOT_ID}.tg-over-charges .tg-card { display: flex; align-items: center; gap: 16px; width: max-content; max-width: calc(100vw - 40px); padding: 8px 12px; }
  body:not(.hud-v2-compact) #${ROOT_ID}.tg-over-charges :is(.tg-chapter, .tg-why, .tg-lookfor, .tg-later, .tg-note, .tg-progress-row) { display: none; }
  body:not(.hud-v2-compact) #${ROOT_ID}.tg-over-charges .tg-head { order: 3; margin: 0; }
  body:not(.hud-v2-compact) #${ROOT_ID}.tg-over-charges .tg-actions { margin: 0; flex-wrap: nowrap; }
  body:not(.hud-v2-compact):has(#${ROOT_ID}.tg-over-charges .tg-card:not([hidden])) #hud #side-panel.charges-panel-active { bottom: 60px; }
  body:not(.hud-v2-compact):has(#${ROOT_ID}.tg-over-charges .tg-card:not([hidden])) #hud #side-panel.charges-panel-active .hcd-card.hc-card { max-height: max(320px, calc(100dvh - 210px)); }
}
.tg-launcher {
  position: relative; width: 44px; height: 44px; padding: 0; border-radius: 50%; cursor: pointer;
  border: 1px solid rgba(126, 224, 138, 0.4); background: rgba(3, 7, 14, 0.85); color: #a7f3b0;
  font-size: 20px; font-weight: 800; display: grid; place-items: center; box-shadow: 0 12px 30px rgba(0,0,0,0.4);
}
.tg-badge {
  position: absolute; top: -4px; right: -4px; min-width: 18px; height: 18px; padding: 0 4px; border-radius: 999px;
  background: #d69644; color: #1c1305; font-size: 10px; font-weight: 800; display: grid; place-items: center;
  white-space: nowrap; font-variant-numeric: tabular-nums;
}
@media (max-width: 520px) {
  #${ROOT_ID} { left: 10px; }
  #${ROOT_ID}.tg-side-end { right: 10px; }
  .tg-card { width: min(250px, calc(100vw - 20px)); }
  .tg-launcher { width: 40px; height: 40px; font-size: 18px; }
}`;
