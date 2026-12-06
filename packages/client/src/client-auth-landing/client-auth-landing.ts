import { hasReturningAccount } from "../client-guest-play/client-guest-play.js";
import { safeLocalStorageGet, safeLocalStorageSet } from "../client-safe-storage/client-safe-storage.js";
import { startLandingMapCanvas, type LandingMapCanvas } from "./client-auth-landing-map-canvas.js";

// Title screen for the sign-in overlay. In login mode the panel has two steps:
// "title" (pitch, Play now, "Sign in or create an account") and "signin" (the
// existing provider list, with Play now as the last, quieter button). Guest
// play stays one tap from launch on both. Someone who chose to sign in before,
// or whose real account signed in on this browser, opens straight on "signin".

export type AuthLandingStep = "title" | "signin";

export const AUTH_LANDING_STEP_KEY = "border-empires:auth-landing-step";

/** An explicit earlier choice wins; otherwise a browser that has seen a real account opens on sign-in. */
export const initialAuthLandingStep = (stored: string | null, returningAccount = false): AuthLandingStep => {
  if (stored === "signin" || stored === "title") return stored;
  return returningAccount ? "signin" : "title";
};

/** Set on <html> while the title step is on screen, so page-level UI (the consent prompt) can make room for it. */
export const AUTH_TITLE_SHOWING_ATTR = "data-auth-title";

/** The login panel itself is on screen: not hidden, not under the loading card, not the setup or magic-link screen. */
const loginPanelShowing = (overlayEl: HTMLElement, panelEl: HTMLElement): boolean =>
  getComputedStyle(overlayEl).display !== "none" && overlayEl.dataset.busy !== "true" && panelEl.dataset.mode === "login";

const titleStepShowing = (overlayEl: HTMLElement, panelEl: HTMLElement): boolean =>
  loginPanelShowing(overlayEl, panelEl) && panelEl.dataset.step === "title";

const createBackdrop = (overlayEl: HTMLElement, reducedMotionOverride: boolean | undefined): LandingMapCanvas | null => {
  const canvas = overlayEl.querySelector<HTMLCanvasElement>("#auth-landing-map");
  if (!canvas) return null;
  const reducedMotion =
    reducedMotionOverride ?? (typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  return startLandingMapCanvas({ canvas, reducedMotion });
};

export const mountAuthLanding = (deps: {
  overlayEl: HTMLElement;
  panelEl: HTMLElement;
  /** Injected for tests; defaults to the user's reduced-motion preference. */
  reducedMotion?: boolean;
  /** Tests pass false to skip the canvas backdrop. */
  animateBackdrop?: boolean;
}): void => {
  // Auth-flow tests drive bindAuthUi with plain-object stand-ins for the DOM.
  if (typeof deps.panelEl?.querySelector !== "function") return;
  const setStep = (step: AuthLandingStep, focus: boolean): void => {
    deps.panelEl.dataset.step = step;
    if (!focus) return;
    const target = step === "signin" ? deps.panelEl.querySelector<HTMLElement>("#auth-landing-back") : deps.panelEl.querySelector<HTMLElement>("#auth-play-now");
    target?.focus();
  };

  setStep(initialAuthLandingStep(safeLocalStorageGet(AUTH_LANDING_STEP_KEY), hasReturningAccount()), false);

  const backdrop = deps.animateBackdrop === false ? null : createBackdrop(deps.overlayEl, deps.reducedMotion);
  const syncTitleShowing = (): void => {
    document.documentElement.toggleAttribute(AUTH_TITLE_SHOWING_ATTR, titleStepShowing(deps.overlayEl, deps.panelEl));
    backdrop?.setActive(loginPanelShowing(deps.overlayEl, deps.panelEl));
  };
  syncTitleShowing();
  if (typeof MutationObserver === "function") {
    const observer = new MutationObserver(syncTitleShowing);
    observer.observe(deps.overlayEl, { attributes: true, attributeFilter: ["style", "data-busy"] });
    observer.observe(deps.panelEl, { attributes: true, attributeFilter: ["data-mode", "data-step"] });
  }

  const showSignIn = deps.panelEl.querySelector<HTMLButtonElement>("#auth-show-signin");
  if (showSignIn) {
    showSignIn.onclick = () => {
      safeLocalStorageSet(AUTH_LANDING_STEP_KEY, "signin");
      setStep("signin", true);
    };
  }
  const back = deps.panelEl.querySelector<HTMLButtonElement>("#auth-landing-back");
  if (back) {
    back.onclick = () => {
      safeLocalStorageSet(AUTH_LANDING_STEP_KEY, "title");
      setStep("title", true);
    };
  }
};
