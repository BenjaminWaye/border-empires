import {
  browserLocalPersistence,
  createUserWithEmailAndPassword,
  isSignInWithEmailLink,
  onAuthStateChanged,
  sendSignInLinkToEmail,
  setPersistence,
  signInWithEmailAndPassword,
  updateProfile,
  type User
} from "firebase/auth";
import { installPublicProfileShare } from "../client-public-house/client-public-house-share.js";
import { createSectorWaitlistController } from "../client-sector-waitlist/client-sector-waitlist.js";
import {
  authLabelForUser as authLabelForUserFromModule,
  seedProfileSetupFields as seedProfileSetupFieldsFromModule,
  setAuthStatus as setAuthStatusFromModule,
  syncAuthOverlay as syncAuthOverlayFromModule,
  syncAuthPanelState as syncAuthPanelStateFromModule
} from "../client-auth-ui/client-auth-ui.js";
import { mountAuthLanding } from "../client-auth-landing/client-auth-landing.js";
import { MOBILE_LOGIN_ZOOM } from "../client-constants.js";
import { setDebugAuthEmail, setGuestIdentityUid } from "../client-debug/client-debug.js";
import { openReportDialog } from "../client-bug-report/client-bug-report-hud.js";
import { clearStoredMapReveal, getMapRevealEnabled } from "../client-map-reveal/client-map-reveal.js";
import { logSignUpConversion, logSignUpIfNewUser } from "./client-auth-flow-analytics.js";
import { createSocketAuthenticator } from "./client-authenticate-socket.js";
import { createActiveSectorTicketProvider, safeSessionStorage } from "../client-hosted-sectors/client-hosted-sector-session.js";
import { createHostingApi } from "../client-hosted-sectors/client-hosted-sectors-api.js";
import { APPLE_PROVIDER_ID, createSsoSignInHandler, DISCORD_PROVIDER_ID, signInProviderLabel, TWITCH_PROVIDER_ID } from "./client-auth-flow-sso.js";
import { safeLocalStorageGet, safeLocalStorageRemove, safeLocalStorageSet } from "../client-safe-storage/client-safe-storage.js";
import { bindGuestPlay, markReturningAccount } from "../client-guest-play/client-guest-play.js";
import { EMAIL_LINK_STORAGE_KEY, initGuestSave, linkOrSignInWithEmailLink } from "../client-guest-save/client-guest-save.js";
import { completeGuestEmailLink, syncGuestSaveBadge } from "../client-guest-save/client-guest-save-panel.js";
import { bindInitTransferProgress } from "../client-init-transfer/client-init-transfer-progress.js";
import type { AuthSession, AuthFlowDeps, ClientAuthFlow } from "./client-auth-flow-types.js";
import { isPhoneViewport } from "../client-panel-nav/client-phone-viewport.js";
import { createProfileSubmitter } from "./client-auth-profile-submit.js";
import { applyDeployWait, DEPLOY_WAIT_DETAIL, retryDeployWaitNow, syncDeployWaitRetryButton } from "../client-auth-deploy-wait/client-auth-deploy-wait.js";
import { syncDeployCountdownCopy } from "../client-deploy-countdown/client-deploy-countdown.js";
import { clearFoundingNameDraft } from "../client-profile-name-field/client-profile-name-field.js";

export type { AuthSession } from "./client-auth-flow-types.js";

// Origin + pathname only, no query/hash — reused so the mailed magic link
// (below) and the post-redirect history cleanup agree on the same
// canonical URL instead of each stripping window.location.href separately.
const stripUrlToOrigin = (): string => {
  const url = new URL(window.location.href);
  url.search = "";
  url.hash = "";
  return url.toString();
};

export const createClientAuthFlow = (deps: AuthFlowDeps): ClientAuthFlow => {
  const {
    state,
    dom,
    firebaseAuth,
    googleProvider,
    twitchProvider,
    discordProvider,
    analytics = () => undefined,
    ws,
    wsUrl,
    requireAuthedSession,
    renderHud,
    devAuthPlayerId
  } = deps;

  const authSession: AuthSession = {
    token: "",
    uid: "",
    emailLinkSentTo: "",
    emailLinkPending: false
  };
  initGuestSave({ firebaseAuth, googleProvider, twitchProvider, discordProvider, analytics, reload: () => window.location.reload(), userAgent: () => navigator.userAgent, pageUrl: () => window.location.href });

  const clearEmailLinkUrl = (): void => {
    try {
      window.history.replaceState({}, document.title, stripUrlToOrigin());
    } catch {
      // If history mutation fails for any reason, leave the URL as-is
      // rather than throwing during auth handling.
    }
  };

  const setAuthStatus = (message: string, tone: "normal" | "error" = "normal"): void =>
    setAuthStatusFromModule(state, dom.authStatusEl, message, tone);

  const syncAuthPanelState = (): void =>
    syncAuthPanelStateFromModule(state, {
      authEmailLinkSentTo: authSession.emailLinkSentTo,
      authPanelEl: dom.authPanelEl,
      authEmailSentAddressEl: dom.authEmailSentAddressEl,
      authProfileColorEl: dom.authProfileColorEl,
      authColorPresetButtons: dom.authColorPresetButtons,
      authColorClashEl: document.getElementById("auth-color-clash"),
      authStatusEl: dom.authStatusEl
    });

  const setAuthBusy = (busy: boolean): void => {
    state.authBusy = busy;
    state.authBusyStartedAt = busy ? (state.authBusyStartedAt || Date.now()) : 0;
  };
  const profileSubmitter = createProfileSubmitter({
    state, ws, firebaseAuth, requireAuthedSession, setAuthBusy, setAuthStatus,
    syncAuthOverlay: () => syncAuthOverlay(),
    readChoice: () => ({ displayName: dom.authProfileNameEl.value.trim(), color: dom.authProfileColorEl.value })
  });
  const sectorWaitlist = createSectorWaitlistController({ state, wsUrl, sync: () => syncAuthOverlay(), getIdToken: async () => firebaseAuth?.currentUser?.getIdToken() });
  installPublicProfileShare({ wsUrl, getIdToken: async () => firebaseAuth?.currentUser?.getIdToken(), accountKey: () => firebaseAuth?.currentUser?.uid });
  const syncAuthOverlay = (): void => {
    syncAuthOverlayFromModule(state, {
      authOverlayEl: dom.authOverlayEl,
      authBusyModalEl: dom.authBusyModalEl,
      authBusyProgressEl: dom.authBusyProgressEl,
      authBusyQuoteEl: dom.authBusyQuoteEl,
      authLoginBtn: dom.authLoginBtn,
      authRegisterBtn: dom.authRegisterBtn,
      authEmailLinkBtn: dom.authEmailLinkBtn,
      authGoogleBtn: dom.authGoogleBtn,
      authTwitchBtn: dom.authTwitchBtn,
      authDiscordBtn: dom.authDiscordBtn,
      authAppleBtn: dom.authAppleBtn,
      authPlayNowBtn: dom.authPlayNowBtn,
      authEmailEl: dom.authEmailEl,
      authPasswordEl: dom.authPasswordEl,
      authDisplayNameEl: dom.authDisplayNameEl,
      authEmailResetBtn: dom.authEmailResetBtn,
      authProfileNameEl: dom.authProfileNameEl,
      authProfileColorEl: dom.authProfileColorEl,
      authProfileSaveBtn: dom.authProfileSaveBtn,
      authBusyTitleEl: dom.authBusyTitleEl,
      authBusyCopyEl: dom.authBusyCopyEl,
      authBusyReportBugBtn: dom.authBusyReportBugBtn,
      authBusySeasonFullNotifyBtn: dom.authBusySeasonFullNotifyBtn,
      authStatusEl: dom.authStatusEl,
      authDebugRouteEl: dom.authDebugRouteEl,
      wsUrl,
      syncAuthPanelState,
      setAuthStatus
    });
    syncDeployCountdownCopy(state, { titleEl: dom.authBusyTitleEl, copyEl: dom.authBusyCopyEl, statusEl: dom.authStatusEl, setAuthStatus });
    syncGuestSaveBadge(state);
    sectorWaitlist.refreshIfNeeded();
    dom.authBusyReportBugBtn.onclick = () => openReportDialog({ kind: "bug", state, wsUrl });
    // Joins the next-Sector waitlist (client-sector-waitlist.ts). The email
    // itself still comes from notifySeasonStarted, which mails every bound
    // account when the next Sector opens; the list records the demand.
    dom.authBusySeasonFullNotifyBtn.onclick = () => void sectorWaitlist.join();
    syncDeployWaitRetryButton({
      state,
      modalEl: dom.authBusyModalEl,
      onRetry: () => {
        retryDeployWaitNow(state, ws, authenticateSocket);
        syncAuthOverlay();
      },
      resync: syncAuthOverlay
    });
    // A held "Enter the map" goes out once INIT restores the session.
    profileSubmitter.flushPending();
  };

  const authLabelForUser = (user: User): string => authLabelForUserFromModule(user);

  const seedProfileSetupFields = (name?: string, color?: string): void =>
    seedProfileSetupFieldsFromModule(
      {
        authProfileNameEl: dom.authProfileNameEl,
        authProfileColorEl: dom.authProfileColorEl,
        syncAuthPanelState
      },
      name,
      color
    );

  // Guards against a duplicate AUTH send on the same socket (e.g. the
  // reconnect scheduler's retry racing the onAuthStateChanged handler below,
  // or Firebase firing onAuthStateChanged more than once for the same sign-in).
  // clearAuthInFlight must be called by the caller (client-network.ts) on
  // INIT/ERROR/close/error so a rejected or dropped login doesn't get stuck
  // unable to retry.
  const sectorTicketProvider = createActiveSectorTicketProvider({
    issueTicket: createHostingApi({ wsUrl, getIdToken: async () => firebaseAuth?.currentUser?.getIdToken() }).issueTicket,
    storage: safeSessionStorage()
  });
  const { authenticateSocket, clearAuthInFlight } = createSocketAuthenticator(firebaseAuth, ws, authSession, devAuthPlayerId, sectorTicketProvider);
  bindInitTransferProgress(ws, state, syncAuthOverlay);

  const completeEmailLinkSignIn = async (emailRaw: string): Promise<void> => {
    if (!firebaseAuth) return;
    const email = emailRaw.trim();
    if (!email) {
      setAuthStatus("Enter the email address that received the sign-in link.", "error");
      syncAuthOverlay();
      return;
    }
    setAuthBusy(true);
    setAuthStatus("Completing email link sign-in...");
    syncAuthOverlay();
    try {
      // A guest's link must LINK the email to the guest account, not sign in (see linkOrSignInWithEmailLink).
      const href = window.location.href;
      const result = await linkOrSignInWithEmailLink(firebaseAuth, email, href);
      if (result.kind === "signed-in") logSignUpIfNewUser(analytics, result.credential, "email-link");
      else void completeGuestEmailLink(result, email, href);
      authSession.emailLinkPending = false;
      authSession.emailLinkSentTo = "";
      safeLocalStorageRemove(EMAIL_LINK_STORAGE_KEY);
      clearEmailLinkUrl();
    } catch (error) {
      // The sign-in code is single-use and short-lived: a failure here means
      // retrying with the same URL/stored email will always fail the same
      // way. Clear both so a reload (or Safari's own retry) starts fresh
      // instead of repeating the identical failure indefinitely.
      authSession.emailLinkPending = false;
      safeLocalStorageRemove(EMAIL_LINK_STORAGE_KEY);
      clearEmailLinkUrl();
      setAuthStatus(error instanceof Error ? error.message : "Email link sign-in failed.", "error");
    } finally {
      setAuthBusy(false);
      syncAuthOverlay();
    }
  };

  const authEmailAndPassword = async (mode: "login" | "register"): Promise<void> => {
    if (!firebaseAuth) return;
    const email = dom.authEmailEl.value.trim();
    const password = dom.authPasswordEl.value;
    const displayName = dom.authDisplayNameEl.value.trim();
    if (!email || !password) {
      setAuthStatus("Email and password are required.", "error");
      syncAuthOverlay();
      return;
    }
    if (mode === "register" && !displayName) {
      setAuthStatus("Display name is required for new accounts.", "error");
      syncAuthOverlay();
      return;
    }
    setAuthBusy(true);
    setAuthStatus(mode === "login" ? "Signing in..." : "Creating account...");
    syncAuthOverlay();
    let authSucceeded = false;
    try {
      if (mode === "login") {
        await signInWithEmailAndPassword(firebaseAuth, email, password);
      } else {
        const cred = await createUserWithEmailAndPassword(firebaseAuth, email, password);
        if (displayName) await updateProfile(cred.user, { displayName });
        logSignUpConversion(analytics, "password");
      }
      authSucceeded = true;
    } catch (error) {
      setAuthStatus(error instanceof Error ? error.message : "Authentication failed.", "error");
    } finally {
      if (!authSucceeded) setAuthBusy(false);
      syncAuthOverlay();
    }
  };

  const bindAuthUi = (): void => {
    // Decorative title screen: a failure there must never leave the sign-in buttons unbound.
    try { mountAuthLanding({ overlayEl: dom.authOverlayEl, panelEl: dom.authPanelEl }); } catch (error) { console.warn("[auth-landing] title screen failed to mount", error); }
    bindGuestPlay({ state, firebaseAuth, analytics, userAgent: () => navigator.userAgent, setAuthBusy, setAuthStatus, syncAuthOverlay, playNowBtn: dom.authPlayNowBtn });
    dom.authLoginBtn.onclick = () => {
      void authEmailAndPassword("login");
    };

    dom.authRegisterBtn.onclick = () => {
      void authEmailAndPassword("register");
    };

    const ssoDeps = {
      firebaseAuth,
      analytics,
      userAgent: () => (typeof navigator !== "undefined" ? navigator.userAgent : undefined),
      clearEmailLinkSentTo: () => {
        authSession.emailLinkSentTo = "";
      },
      setAuthBusy,
      setAuthStatus,
      syncAuthOverlay
    };
    dom.authGoogleBtn.onclick = createSsoSignInHandler(ssoDeps, googleProvider && { provider: googleProvider, label: "Google", method: "google.com" });
    dom.authTwitchBtn.onclick = createSsoSignInHandler(ssoDeps, twitchProvider && { provider: twitchProvider, label: "Twitch", method: TWITCH_PROVIDER_ID });
    dom.authDiscordBtn.onclick = createSsoSignInHandler(ssoDeps, discordProvider && { provider: discordProvider, label: "Discord", method: DISCORD_PROVIDER_ID });
    // Apple has no web provider yet: the button is shown only in the iOS app, which signs in natively.
    if (dom.authAppleBtn) dom.authAppleBtn.onclick = createSsoSignInHandler(ssoDeps, { label: "Apple", method: APPLE_PROVIDER_ID });

    dom.authEmailLinkBtn.onclick = async () => {
      if (!firebaseAuth) return;
      const email = dom.authEmailEl.value.trim();
      if (authSession.emailLinkPending && isSignInWithEmailLink(firebaseAuth, window.location.href)) {
        await completeEmailLinkSignIn(email);
        return;
      }
      if (!email) {
        setAuthStatus("Enter your email first.", "error");
        syncAuthOverlay();
        return;
      }
      setAuthBusy(true);
      setAuthStatus("Sending sign-in link...");
      syncAuthOverlay();
      try {
        await sendSignInLinkToEmail(firebaseAuth, email, {
          url: stripUrlToOrigin(),
          handleCodeInApp: true
        });
        safeLocalStorageSet(EMAIL_LINK_STORAGE_KEY, email);
        authSession.emailLinkSentTo = email;
        setAuthStatus("");
      } catch (error) {
        authSession.emailLinkSentTo = "";
        setAuthStatus(error instanceof Error ? error.message : "Could not send email link.", "error");
      } finally {
        setAuthBusy(false);
        syncAuthOverlay();
      }
    };

    dom.authEmailResetBtn.onclick = () => {
      authSession.emailLinkSentTo = "";
      setAuthStatus("");
      dom.authEmailEl.focus();
      syncAuthOverlay();
    };

    dom.authProfileSaveBtn.onclick = () => profileSubmitter.submitFromForm();
  };

  const bindFirebaseAuth = (): void => {
    state.authConfigured = Boolean(firebaseAuth);
    if (firebaseAuth) {
      // Cover the raw login panel with the spinner until the async
      // onAuthStateChanged check below confirms there's no persisted user —
      // otherwise every boot flashes "Sign in" before settling.
      setAuthBusy(true);
      state.authBusyTitle = "Securing session";
      state.authBusyDetail = "Checking your saved session...";
    }
    syncAuthOverlay();

    if (firebaseAuth) {
      void setPersistence(firebaseAuth, browserLocalPersistence);
      onAuthStateChanged(firebaseAuth, async (user) => {
        // The localhost dev login (?devPlayerId=) authenticates the socket with
        // the raw player id and never has a Firebase user, so Firebase's
        // "signed out" callback must not tear down that already-ready session.
        if (!user && devAuthPlayerId) return;
        if (!user) {
          setDebugAuthEmail("");
          setGuestIdentityUid("");
          state.mapRevealEligible = false;
          state.mapRevealEnabled = false;
          state.authReady = false;
          state.authSessionReady = false;
          state.authUserLabel = "";
          state.authEmail = "";
          state.profileSetupRequired = false;
          state.authIsGuest = false;
          authSession.token = "";
          authSession.uid = "";
          setAuthBusy(false);
          state.authRetrying = false;
          state.authRetryAttempt = 0;
          state.authRetryNextAt = 0;
          dom.authProfileNameEl.value = "";
          clearFoundingNameDraft();
          dom.authProfileColorEl.value = "#38b000";
          if (dom.authProfileColorEl.dataset) delete dom.authProfileColorEl.dataset.picked; // the next account starts unpicked
          syncAuthOverlay();
          return;
        }
        authSession.emailLinkSentTo = "";
        const authEmail = user.email ?? undefined;
        setDebugAuthEmail(authEmail);
        // Before any per-account storage read below: a guest gets its own scope (debugAuthIdentityKeyForEmail).
        setGuestIdentityUid(user.isAnonymous ? user.uid : "");
        // Force fog admin to re-activate reveal on every sign-in. A stale "1" in
        // localStorage from a prior session caused syncDesiredFogDisabled to
        // auto-resend REQUEST_REVEAL_MAP on connect, which triggers a full-world
        // refresh on every TILE_DELTA_BATCH and starves login bootstrap.
        clearStoredMapReveal(authEmail ?? null);
        state.mapRevealEligible = false;
        state.authEmail = authEmail ?? "";
        state.authIsGuest = user.isAnonymous;
        if (!user.isAnonymous) markReturningAccount();
        state.mapRevealEnabled = getMapRevealEnabled({
          enabledForAccount: state.mapRevealEligible,
          authEmail: authEmail ?? null
        });
        state.authReady = true;
        state.authSessionReady = false;
        // The phone screen, not the HUD layout drawn on it (client-phone-viewport.ts).
        if (isPhoneViewport()) {
          state.zoom = MOBILE_LOGIN_ZOOM;
        }
        setAuthBusy(true);
        state.authRetrying = false;
        state.authUserLabel = authLabelForUser(user);
        state.authBusyTitle = "Securing session";
        const providerLabel = signInProviderLabel(user);
        state.authBusyDetail = `Loading your ${providerLabel} session and waiting for the realtime server connection.`;
        if (user.isAnonymous) state.authBusyDetail = "Loading your guest session and waiting for the realtime server connection.";
        seedProfileSetupFields(user.displayName ?? user.email?.split("@")[0] ?? "", dom.authProfileColorEl.value);
        setAuthStatus("Authorizing empire...");
        syncAuthOverlay();
        try {
          state.authBusyTitle = "Connecting your empire...";
          state.authBusyDetail = `Realtime connection open. Sending your ${providerLabel} session for ${state.authUserLabel}...`;
          setAuthStatus(`Connected to the game server. Syncing ${state.authUserLabel}...`);
          if (ws.readyState === ws.OPEN) {
            // Routed through the guarded authenticateSocket (not a direct
            // ws.send here) so this can never race a concurrent AUTH send
            // from the reconnect scheduler or a second onAuthStateChanged
            // firing for the same sign-in.
            await authenticateSocket();
          } else {
            // Recovery pauses while signed out. A later sign-in must reopen
            // a closed transport instead of waiting for an absent retry.
            // A dead socket here is usually a deploy restart: wait, don't
            // show the server URL.
            const socketDown = ws.readyState === ws.CLOSED || ws.readyState === ws.CLOSING;
            if (socketDown) ws.reconnect();
            setAuthBusy(true);
            if (socketDown) applyDeployWait(state);
            else state.authBusyDetail = "Connecting…";
            setAuthStatus(socketDown ? DEPLOY_WAIT_DETAIL : "Connecting…");
          }
        } catch (error) {
          state.authSessionReady = false;
          setAuthBusy(false);
          state.authBusyTitle = "";
          state.authBusyDetail = "";
          setAuthStatus(error instanceof Error ? error.message : "Could not authorize this session.", "error");
        } finally {
          syncAuthOverlay();
          renderHud();
        }
      });
    }

    try {
      if (firebaseAuth && isSignInWithEmailLink(firebaseAuth, window.location.href)) {
        const storedEmail = safeLocalStorageGet(EMAIL_LINK_STORAGE_KEY) ?? dom.authEmailEl.value.trim();
        if (storedEmail) {
          void completeEmailLinkSignIn(storedEmail);
        } else {
          authSession.emailLinkPending = true;
          authSession.emailLinkSentTo = "";
          setAuthStatus("Enter the email address that received the sign-in link, then press Continue with Email.");
          syncAuthOverlay();
        }
      }
    } catch (error) {
      // Detecting/handling the email-sign-in link touched a Firebase SDK or
      // browser storage call that threw (e.g. Safari private browsing).
      // Clear the stale link params so a reload doesn't repeat the crash,
      // and fall back to the normal login form instead of leaving the app
      // stuck mid-bootstrap.
      clearEmailLinkUrl();
      setAuthStatus(error instanceof Error ? error.message : "Could not process the sign-in link.", "error");
      syncAuthOverlay();
    }
  };

  return {
    authSession,
    setAuthStatus,
    syncAuthPanelState,
    syncAuthOverlay,
    authLabelForUser,
    seedProfileSetupFields,
    authenticateSocket,
    clearAuthInFlight,
    bindAuthUi,
    bindFirebaseAuth
  };
};
