// "Your empire fell" + Redeploy. A knocked-out House no longer lands on its
// own (owner decision 2026-11-29): it stays landless until its player presses
// Redeploy, which sends REDEPLOY_HOUSE. The simulation refuses it while the
// House holds any land, and while no landing site is free (that refusal shows
// as an action-failure message; the button re-arms so the player can retry).
// Shown once the player has been in the contest with no land for
// LANDING_WAIT_DELAY_MS, so a map still loading does not flash it.
import "./client-landing-wait.css";

const PANEL_ID = "landing-wait-notice";
export const LANDING_WAIT_DELAY_MS = 5_000;
export const REDEPLOY_TITLE = "Your empire fell";
export const REDEPLOY_BUTTON_TEXT = "Redeploy";
/** How long the button stays disabled after a press before it can be pressed again. */
export const REDEPLOY_RETRY_MS = 5_000;

export type LandingWaitState = {
  me: string;
  authSessionReady: boolean;
  needsSeasonJoin: boolean;
  seasonPending: boolean;
  hasOwnedTileInCache: boolean;
  seasonWinner?: unknown;
};

const isLandless = (state: LandingWaitState): boolean =>
  Boolean(state.me) && state.authSessionReady && !state.needsSeasonJoin && !state.seasonPending && !state.seasonWinner && !state.hasOwnedTileInCache;

// One slot for this page: when the player last became landless.
let landlessSince: number | undefined;

export const resetLandingWaitForTests = (): void => {
  landlessSince = undefined;
};

export const shouldShowLandingWait = (state: LandingWaitState, now: number): boolean => {
  if (!isLandless(state)) {
    landlessSince = undefined;
    return false;
  }
  landlessSince ??= now;
  return now - landlessSince >= LANDING_WAIT_DELAY_MS;
};

const buildPanel = (doc: Document, redeploy: () => boolean): HTMLElement => {
  const panel = doc.createElement("div");
  panel.id = PANEL_ID;
  panel.className = "landing-wait-notice";
  panel.setAttribute("role", "dialog");
  panel.setAttribute("aria-labelledby", "landing-wait-title");
  const title = doc.createElement("h2");
  title.id = "landing-wait-title";
  title.className = "landing-wait-title";
  title.textContent = REDEPLOY_TITLE;
  const button = doc.createElement("button");
  button.type = "button";
  button.className = "landing-wait-redeploy";
  button.textContent = REDEPLOY_BUTTON_TEXT;
  button.addEventListener("click", () => {
    if (!redeploy()) return;
    button.disabled = true;
    setTimeout(() => {
      button.disabled = false;
    }, REDEPLOY_RETRY_MS);
  });
  panel.append(title, button);
  return panel;
};

export const syncLandingWaitNotice = (
  state: LandingWaitState,
  redeploy: () => boolean,
  now: number = Date.now(),
  doc: Document | undefined = typeof document === "undefined" ? undefined : document
): void => {
  if (!doc) return;
  const existing = doc.getElementById(PANEL_ID);
  if (!shouldShowLandingWait(state, now)) {
    existing?.remove();
    return;
  }
  if (existing) return;
  (doc.getElementById("hud") ?? doc.body).append(buildPanel(doc, redeploy));
};
