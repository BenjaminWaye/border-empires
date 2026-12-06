import { safeLocalStorageGet, safeLocalStorageSet } from "../client-safe-storage/client-safe-storage.js";
import { startLandingMapCanvas } from "./client-auth-landing-map-canvas.js";

// Title screen for the sign-in overlay. In login mode the panel has two steps:
// "title" (pitch, Play now, "I already have an account") and "signin" (the
// existing provider list, with Play now still on top). Guest play stays one
// tap from launch on both. Someone who chose to sign in before opens straight
// on "signin" next time.

export type AuthLandingStep = "title" | "signin";

export const AUTH_LANDING_STEP_KEY = "border-empires:auth-landing-step";

export const initialAuthLandingStep = (stored: string | null): AuthLandingStep =>
  stored === "signin" ? "signin" : "title";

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

  setStep(initialAuthLandingStep(safeLocalStorageGet(AUTH_LANDING_STEP_KEY)), false);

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

  if (deps.animateBackdrop === false) return;
  const canvas = deps.overlayEl.querySelector<HTMLCanvasElement>("#auth-landing-map");
  if (!canvas) return;
  const reducedMotion = deps.reducedMotion ?? (typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  startLandingMapCanvas({
    canvas,
    reducedMotion,
    // Only animate while the overlay is up and showing the login panel (not the busy/loading card).
    isShown: () => deps.overlayEl.style.display !== "none" && deps.overlayEl.dataset.busy !== "true"
  });
};
