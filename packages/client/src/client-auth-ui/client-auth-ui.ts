import type { User } from "firebase/auth";
import { AUTH_BUSY_DIAGNOSTICS_THRESHOLD_MS } from "../client-constants.js";
import type { ClientState } from "../client-state/client-state.js";
import { describeInitTransfer } from "../client-init-transfer/client-init-transfer-progress.js";
import { pickLoginLoreQuote, pageLoginLoreQuoteSeed, renderLoreQuoteFigure } from "../client-login-lore-quotes/client-login-lore-quotes.js";
import { describeMapPrep } from "../client-map-prep/client-map-prep.js";
import { PROFILE_NAME_MAX_LENGTH, readFoundingNameDraft, syncProfileNameCount } from "../client-profile-name-field/client-profile-name-field.js";
import { sectorWaitlistButtonLabel } from "../client-sector-waitlist/client-sector-waitlist.js";
import { freeEmpireColors, type EmpireColorsInUse } from "@border-empires/shared";
import { colorsInUseFor, freeStartingColor, markClashingSwatches, syncColorClashNote, takeStaleColorRefusal } from "../client-color-clash/client-color-clash.js";

export const setAuthStatus = (
  state: Pick<ClientState, "authError">,
  authStatusEl: HTMLElement,
  message: string,
  tone: "normal" | "error" = "normal"
): void => {
  state.authError = tone === "error" ? message : "";
  authStatusEl.textContent = message;
  authStatusEl.dataset.tone = tone;
};

// Populates a row of colour-swatch buttons from server-suggested colours and
// marks whichever one matches `activeColor` as selected. Shared by the
// onboarding profile-setup panel and the Settings "Edit Name & Colour"
// overlay so both pickers behave identically. Swatches the gateway would
// refuse are greyed out. When the server suggested none (an older gateway
// on a full map), the swatches are drawn from the same shared free colours
// rather than left on stale defaults; spare buttons are hidden.
export const syncColorSwatchButtons = (
  buttons: NodeListOf<HTMLButtonElement> | HTMLButtonElement[],
  suggestedColors: string[],
  activeColor: string,
  inUse: EmpireColorsInUse = { exact: [], empires: [] }
): void => {
  const colors = suggestedColors.length ? suggestedColors : freeEmpireColors(buttons.length, inUse);
  buttons.forEach((btn, i) => {
    const c = colors[i];
    btn.hidden = !c;
    if (c) {
      btn.dataset.color = c;
      btn.style.setProperty("--swatch", c);
    } else {
      delete btn.dataset.color;
    }
  });
  const normalizedActive = activeColor.toLowerCase();
  buttons.forEach((btn) => {
    btn.dataset.selected = btn.dataset.color?.toLowerCase() === normalizedActive ? "true" : "false";
  });
  markClashingSwatches(buttons, inUse);
};

export const syncAuthPanelState = (
  state: Pick<ClientState, "profileSetupRequired" | "suggestedColors" | "me" | "playerColors" | "playerNames"> & Partial<Pick<ClientState, "authError">>,
  deps: {
    authEmailLinkSentTo: string;
    authPanelEl: HTMLElement;
    authEmailSentAddressEl: HTMLElement;
    authProfileColorEl: HTMLInputElement;
    authColorPresetButtons: NodeListOf<HTMLButtonElement> | HTMLButtonElement[];
    /** "Too close to X's colour" note under the custom colour; absent in tests without the panel. */
    authColorClashEl?: HTMLElement | null;
    /** The status line under Enter the map: a colour refusal shown there is cleared once another colour is picked. */
    authStatusEl?: HTMLElement | null;
  }
): void => {
  deps.authPanelEl.dataset.mode = state.profileSetupRequired ? "setup" : deps.authEmailLinkSentTo ? "sent" : "login";
  deps.authEmailSentAddressEl.textContent = deps.authEmailLinkSentTo;
  // The colour picker only shows in setup mode. This runs on every HUD render,
  // in game too, so checking colours for a hidden picker was pure cost
  // (bug report bc313812). Entering setup runs it again with fresh colours.
  if (!state.profileSetupRequired) return;
  const inUse = colorsInUseFor(state);
  // Until the player picks (a swatch, the custom input or "Use this" set data-picked), never open on a refused colour
  // (UI review 2026-11-30). The colour INIT gives (player.tileColor) is kept: the gateway already makes a provisional
  // one free (init-color-fields.ts), and a stored one is accepted unchanged by SET_PROFILE.
  const ownColor = state.playerColors.get(state.me);
  if (deps.authProfileColorEl.dataset.picked !== "true" && deps.authProfileColorEl.value.toLowerCase() !== ownColor?.toLowerCase()) {
    deps.authProfileColorEl.value = freeStartingColor(deps.authProfileColorEl.value, state.suggestedColors, inUse);
  }
  syncColorSwatchButtons(deps.authColorPresetButtons, state.suggestedColors, deps.authProfileColorEl.value, inUse);
  // One tap on the suggestion applies it (playtest 2026-11-28: players typed "Try: #..." in by hand).
  const applySuggestion = (hex: string): void => {
    deps.authProfileColorEl.value = hex;
    deps.authProfileColorEl.dataset.picked = "true";
    syncAuthPanelState(state, deps);
  };
  syncColorClashNote(deps.authColorClashEl, deps.authProfileColorEl.value, inUse, ownColor, applySuggestion);
  const stale = takeStaleColorRefusal(deps.authProfileColorEl.value);
  if (stale !== undefined && deps.authStatusEl && deps.authStatusEl.textContent === stale) {
    if (state.authError === stale) state.authError = "";
    deps.authStatusEl.textContent = "";
    deps.authStatusEl.dataset.tone = "normal";
  }
};

export const syncAuthOverlay = (
  state: Pick<
    ClientState,
    | "authSessionReady"
    | "initTransfer"
    | "mapPrep"
    | "profileSetupRequired"
    | "authBusy"
    | "authBusyStartedAt"
    | "authConfigured"
    | "authError"
    | "authReady"
    | "authBusyTitle"
    | "authBusyDetail"
    | "activeBackend"
    | "bridgeDebugWsUrl"
    | "seasonFull"
    | "seasonFullNotifyAcknowledged"
    | "sectorWaitlistCount"
    | "sectorWaitlistJoinFailed"
    | "authEmail"
  >,
  deps: {
    authOverlayEl: HTMLElement;
    authBusyModalEl: HTMLElement;
    authLoginBtn: HTMLButtonElement;
    authRegisterBtn: HTMLButtonElement;
    authEmailLinkBtn: HTMLButtonElement;
    authGoogleBtn: HTMLButtonElement;
    authTwitchBtn: HTMLButtonElement;
    authDiscordBtn: HTMLButtonElement;
    authAppleBtn?: HTMLButtonElement | undefined;
    authPlayNowBtn: HTMLButtonElement;
    authEmailEl: HTMLInputElement;
    authPasswordEl: HTMLInputElement;
    authDisplayNameEl: HTMLInputElement;
    authEmailResetBtn: HTMLButtonElement;
    authProfileNameEl: HTMLInputElement;
    authProfileColorEl: HTMLInputElement;
    authProfileSaveBtn: HTMLButtonElement;
    authBusyTitleEl: HTMLElement;
    authBusyCopyEl: HTMLElement;
    /** World-download bar for the chunked INIT transfer; optional so partial test doms still render. */
    authBusyProgressEl?: HTMLElement;
    authBusyQuoteEl?: HTMLElement;
    authBusyReportBugBtn: HTMLButtonElement;
    authBusySeasonFullNotifyBtn: HTMLButtonElement;
    authStatusEl: HTMLElement;
    authDebugRouteEl: HTMLElement;
    wsUrl: string;
    syncAuthPanelState: () => void;
    setAuthStatus: (message: string, tone?: "normal" | "error") => void;
  }
): void => {
  const authBusyElapsedMs = state.authBusy && state.authBusyStartedAt > 0 ? Math.max(0, Date.now() - state.authBusyStartedAt) : 0;
  const authBusyElapsedSec = Math.floor(authBusyElapsedMs / 1000);
  // Same reasoning as the post-connect map-loading overlay's soft-hint stage
  // (client-map-loading-view.ts): a login stuck here past 8s is already
  // abnormal, so offer a low-risk "grab diagnostics" affordance immediately
  // rather than leaving the user staring at a spinner with no recourse.
  // This overlay never had ANY escalation before — it's the first thing
  // shown (during raw Firebase auth / initial LOGIN_PHASE), so unlike the
  // map-loading overlay there's no later "action affordance" stage; this is
  // the only chance to offer help before auth resolves or the user gives up.
  deps.authBusyReportBugBtn.style.display =
    state.authBusy && !state.seasonFull && authBusyElapsedMs >= AUTH_BUSY_DIAGNOSTICS_THRESHOLD_MS ? "" : "none";
  deps.authBusySeasonFullNotifyBtn.style.display = state.authBusy && state.seasonFull ? "" : "none";
  deps.authBusySeasonFullNotifyBtn.disabled = state.seasonFullNotifyAcknowledged;
  deps.authBusySeasonFullNotifyBtn.textContent = sectorWaitlistButtonLabel(state);
  const resolvedWsUrl = state.bridgeDebugWsUrl || deps.wsUrl;
  let resolvedFlyApp = "non-fly";
  try {
    const host = new URL(resolvedWsUrl).hostname.toLowerCase();
    if (host.endsWith(".fly.dev") || host.endsWith(".flycast")) {
      resolvedFlyApp = host.split(".")[0] ?? host;
    } else {
      resolvedFlyApp = host;
    }
  } catch {
    resolvedFlyApp = "unknown";
  }
  deps.authDebugRouteEl.textContent = `Backend ${state.activeBackend} • WS ${resolvedWsUrl} • Host ${resolvedFlyApp}`;

  // After INIT the overlay stays up through the staged 3D map build.
  const mapPrepView = state.mapPrep && !state.authError ? describeMapPrep(state.mapPrep, Date.now()) : null;
  const busy = state.authBusy || mapPrepView !== null;
  deps.authOverlayEl.style.display = state.authSessionReady && !state.profileSetupRequired && !mapPrepView ? "none" : "grid";
  deps.authOverlayEl.dataset.busy = busy ? "true" : "false";
  // The busy modal is centered in a viewport-tall card; scroll back so it is not left below the fold.
  if (busy) deps.authOverlayEl.scrollTop = 0;
  deps.authBusyModalEl.setAttribute("aria-hidden", busy ? "false" : "true");
  // The quote stays for the whole load, slow-login diagnostics included.
  // Only an error or a full Sector, which end the wait, take its place.
  if (deps.authBusyQuoteEl) {
    const waiting = busy && !state.authError && !state.seasonFull;
    renderLoreQuoteFigure(deps.authBusyQuoteEl, waiting ? pickLoginLoreQuote(pageLoginLoreQuoteSeed()) : null);
  }
  deps.authLoginBtn.disabled = state.authBusy || !state.authConfigured;
  deps.authRegisterBtn.disabled = state.authBusy || !state.authConfigured;
  deps.authEmailLinkBtn.disabled = state.authBusy || !state.authConfigured;
  deps.authGoogleBtn.disabled = state.authBusy || !state.authConfigured;
  deps.authTwitchBtn.disabled = state.authBusy || !state.authConfigured;
  deps.authDiscordBtn.disabled = state.authBusy || !state.authConfigured;
  if (deps.authAppleBtn) deps.authAppleBtn.disabled = state.authBusy || !state.authConfigured;
  deps.authPlayNowBtn.disabled = state.authBusy || !state.authConfigured;
  deps.authEmailEl.disabled = state.authBusy || !state.authConfigured;
  deps.authPasswordEl.disabled = state.authBusy || !state.authConfigured;
  deps.authDisplayNameEl.disabled = state.authBusy || !state.authConfigured;
  deps.authEmailResetBtn.disabled = state.authBusy;
  deps.authProfileNameEl.disabled = state.authBusy || !state.authConfigured;
  syncProfileNameCount(deps.authProfileNameEl);
  deps.authProfileColorEl.disabled = state.authBusy || !state.authConfigured;
  deps.authProfileSaveBtn.disabled = state.authBusy || !state.authConfigured;
  // Chunked INIT download (client-init-transfer): real progress replaces the
  // gateway's last LOGIN_PHASE text, which otherwise sits unchanged while a
  // large INIT downloads and is parsed.
  const initTransferView =
    state.initTransfer && state.authBusy && !state.authSessionReady && !state.authError ? describeInitTransfer(state.initTransfer) : null;
  const stageView = mapPrepView ?? initTransferView;
  if (deps.authBusyProgressEl) syncInitTransferProgressBar(deps.authBusyProgressEl, stageView?.percent ?? null);
  deps.authBusyTitleEl.textContent =
    stageView?.title || state.authBusyTitle || (state.profileSetupRequired ? "Preparing your banner..." : "Connecting your empire...");
  const busyCopy = state.authError
    ? state.authError
    : stageView?.detail ||
      state.authBusyDetail ||
      deps.authStatusEl.textContent?.trim() ||
      "Please wait while we finish sign-in and sync your starting state.";
  // The transfer view carries its own "time left", which beats "elapsed".
  deps.authBusyCopyEl.textContent =
    authBusyElapsedSec > 0 && !state.authError && !stageView ? `${busyCopy} (${authBusyElapsedSec}s elapsed)` : busyCopy;
  deps.syncAuthPanelState();
  if (!state.authConfigured) {
    deps.setAuthStatus("Firebase auth is not configured. Set the VITE_FIREBASE_* env vars.", "error");
  } else if (state.profileSetupRequired && !state.authBusy && !state.authError) {
    deps.setAuthStatus("One last step before the campaign begins.");
  } else if (!state.authReady && !state.authBusy && !state.authError) {
    deps.setAuthStatus("");
  }
};

const syncInitTransferProgressBar = (bar: HTMLElement, percent: number | null): void => {
  bar.hidden = percent === null;
  if (percent === null) return;
  bar.setAttribute("aria-valuenow", String(percent));
  // Jump straight to full: the width transition runs on the main thread, and
  // the INIT build that follows blocks it, freezing the bar mid-animation.
  bar.dataset.complete = percent >= 100 ? "true" : "false";
  bar.style.setProperty("--auth-busy-progress", `${percent}%`);
};

export const authLabelForUser = (user: User): string =>
  user.displayName?.trim() || user.email?.trim() || (user.isAnonymous ? "Guest" : "Authenticated user");

export const seedProfileSetupFields = (
  deps: {
    authProfileNameEl: HTMLInputElement;
    authProfileColorEl: HTMLInputElement;
    syncAuthPanelState: () => void;
  },
  name?: string,
  color?: string
): void => {
  // A name the player already typed this tab session beats the suggestion,
  // so a reconnect or reload before "Enter the map" keeps it.
  const cleanedName = readFoundingNameDraft() || (name ?? "").trim();
  if (cleanedName) deps.authProfileNameEl.value = cleanedName.slice(0, PROFILE_NAME_MAX_LENGTH);
  syncProfileNameCount(deps.authProfileNameEl);
  if (color && /^#[0-9a-fA-F]{6}$/.test(color)) deps.authProfileColorEl.value = color;
  deps.syncAuthPanelState();
};
