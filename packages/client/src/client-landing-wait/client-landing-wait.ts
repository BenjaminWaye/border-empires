// "Your empire fell" + Redeploy. A knocked-out House no longer lands on its
// own (owner decision 2026-11-29): it stays landless until its player presses
// Redeploy, which sends REDEPLOY_HOUSE. The simulation refuses it while the
// House holds any land, and while no landing site is free (that refusal shows
// as an action-failure message; the button re-arms so the player can retry).
// The server's live PLAYER_UPDATE `landless` flag decides; the tile cache's
// hasOwnedTileInCache is sticky mid-session (it only resets at INIT), so it is
// only the fallback before the first update, behind a longer delay so a map
// still loading does not flash it.
import "./client-landing-wait.css";

const PANEL_ID = "landing-wait-notice";
/** After the server says the House is landless. */
export const LANDING_WAIT_DELAY_MS = 2_000;
/** Fallback before any PLAYER_UPDATE: no owned tile cached for this long. */
export const LANDING_WAIT_FALLBACK_DELAY_MS = 15_000;
export const REDEPLOY_TITLE = "Your empire fell";
export const REDEPLOY_BUTTON_TEXT = "Redeploy";
/** What Redeploy does, under the button: the card used to offer it with no cost or effect (playtest run 6, pt-optimiser). */
export const REDEPLOY_EFFECT_TEXT = "Calls down a new AFC on free land, if any is left.";
/** How long the button stays disabled after a press before it can be pressed again. */
export const REDEPLOY_RETRY_MS = 5_000;

export type LandingWaitState = {
  me: string;
  authSessionReady: boolean;
  needsSeasonJoin: boolean;
  seasonPending: boolean;
  hasOwnedTileInCache: boolean;
  /** PLAYER_UPDATE `landless`; undefined until the first update. */
  houseLandless?: boolean | undefined;
  seasonWinner?: unknown;
  /** Who took most of the land: the elimination notice's fellToPlayerId, resolved to a name. */
  fellToName?: string | undefined;
};

/** The cause line: a knock-out with no cause read as a sync bug (playtest run 6, pt-predator). */
export const redeployCauseText = (fellToName: string | undefined): string =>
  fellToName ? `Your land fell to ${fellToName}.` : "";

const inContest = (state: LandingWaitState): boolean =>
  Boolean(state.me) && state.authSessionReady && !state.needsSeasonJoin && !state.seasonPending && !state.seasonWinner;

const isLandless = (state: LandingWaitState): boolean =>
  inContest(state) && (state.houseLandless ?? !state.hasOwnedTileInCache);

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
  return now - landlessSince >= (state.houseLandless === true ? LANDING_WAIT_DELAY_MS : LANDING_WAIT_FALLBACK_DELAY_MS);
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
  const cause = doc.createElement("p");
  cause.className = "landing-wait-cause";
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
  const effect = doc.createElement("p");
  effect.className = "landing-wait-effect";
  effect.textContent = REDEPLOY_EFFECT_TEXT;
  panel.append(title, cause, button, effect);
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
  const panel = existing ?? buildPanel(doc, redeploy);
  if (!existing) (doc.getElementById("hud") ?? doc.body).append(panel);
  // The notice can arrive after the card is up, so the line is refreshed on every sync.
  const cause = panel.querySelector<HTMLElement>(".landing-wait-cause");
  if (cause) {
    cause.textContent = redeployCauseText(state.fellToName);
    cause.hidden = cause.textContent === "";
  }
};
