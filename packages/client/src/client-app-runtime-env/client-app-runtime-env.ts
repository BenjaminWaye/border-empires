import { getApps, initializeApp, type FirebaseOptions } from "firebase/app";
import { Capacitor } from "@capacitor/core";
import { getAnalytics, setAnalyticsCollectionEnabled, setConsent } from "firebase/analytics";
import { deleteInstallations, getInstallations } from "firebase/installations";
import { createAnalyticsConsent, type AnalyticsConsentController, type AnalyticsSource } from "../client-analytics-consent/client-analytics-consent.js";
import { GoogleAuthProvider, OAuthProvider, getAuth, initializeAuth, indexedDBLocalPersistence, browserLocalPersistence } from "firebase/auth";
import { isStagingHostname, selectBackend } from "../client-backend-selector/client-backend-selector.js";
import { createMultiplexWebSocket } from "../client-multiplex-websocket/client-multiplex-websocket.js";
import type { ClientState } from "../client-state/client-state.js";
import { DISCORD_PROVIDER_ID, TWITCH_PROVIDER_ID } from "../client-auth-flow/client-auth-flow-sso.js";
import { hostedSectorsEnabled, hostedSectorIdFromSearch, leaveHostedSectorWhenRefused, readHostedSectorSession, safeSessionStorage, setActiveHostedSectorSession } from "../client-hosted-sectors/client-hosted-sector-session.js";

// The default Firebase authDomain (border-empires.firebaseapp.com) is a
// different origin than the app itself (play.borderempires.com /
// staging.borderempires.com). Google sign-in's OAuth handshake round-trips
// through that authDomain's /__/auth/handler page, which needs
// sessionStorage to track the pending operation — and mobile browsers
// increasingly partition/block storage for that kind of third-party
// context, surfacing as Firebase's raw "auth/missing-initial-state" error.
// vercel.json proxies /__/auth/* and /__/firebase/* back to
// border-empires.firebaseapp.com so the handler can be served from the
// app's own origin instead; defaulting authDomain to the current hostname
// here makes that handler traffic first-party and avoids the partitioning
// entirely.
//
// Only applied on the two known custom domains: Google's OAuth client only
// has redirect URIs registered for those, so any other host (localhost,
// Vercel preview deployments like *-git-branch-*.vercel.app) must keep
// using the firebaseapp.com default or sign-in fails immediately with
// redirect_uri_mismatch instead of reaching the storage-partitioning bug
// at all.
const FALLBACK_AUTH_DOMAIN = "border-empires.firebaseapp.com";
const CUSTOM_AUTH_DOMAIN_HOSTNAMES = new Set(["play.borderempires.com", "staging.borderempires.com"]);

// Google signs a browser with one Google session straight back into it unless
// asked to show the account picker, so Switch account on the join card
// (client-join-season-account/) could never reach a second account.
export const createGoogleProvider = (): GoogleAuthProvider => {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });
  return provider;
};

// Twitch is a custom OpenID Connect provider (Firebase Identity Platform,
// provider id "oidc.twitch"). Twitch only puts the email in the ID token when
// it is asked for explicitly through the OIDC claims parameter, and the
// user:read:email scope is required for that claim.
export const createTwitchProvider = (): OAuthProvider => {
  const provider = new OAuthProvider(TWITCH_PROVIDER_ID);
  provider.addScope("openid");
  provider.addScope("user:read:email");
  provider.setCustomParameters({
    claims: JSON.stringify({ id_token: { email: null, email_verified: null, preferred_username: null } })
  });
  return provider;
};

// Discord is also a custom OpenID Connect provider (provider id
// "oidc.discord"). The email scope is what puts email / email_verified in
// Discord's ID token; identify gives the username.
export const createDiscordProvider = (): OAuthProvider => {
  const provider = new OAuthProvider(DISCORD_PROVIDER_ID);
  provider.addScope("openid");
  provider.addScope("identify");
  provider.addScope("email");
  return provider;
};

const defaultAuthDomain = (): string => {
  if (typeof window === "undefined") return FALLBACK_AUTH_DOMAIN;
  const hostname = window.location.hostname.toLowerCase();
  return CUSTOM_AUTH_DOMAIN_HOSTNAMES.has(hostname) ? hostname : FALLBACK_AUTH_DOMAIN;
};

export const createClientFirebaseSetup = (): {
  firebaseAuth: ReturnType<typeof getAuth> | undefined;
  googleProvider: GoogleAuthProvider | undefined;
  twitchProvider: OAuthProvider | undefined;
  discordProvider: OAuthProvider | undefined;
  analytics: AnalyticsSource;
  /** Undefined where analytics cannot run at all (the native apps, no measurement id): nothing to ask. */
  analyticsConsent: AnalyticsConsentController | undefined;
} => {
  const apiKey = (import.meta.env.VITE_FIREBASE_API_KEY as string | undefined) ?? "AIzaSyCJP6fuxWLAHykFOTWDyxnkaNVnVAlNX8g";
  const authDomain = (import.meta.env.VITE_FIREBASE_AUTH_DOMAIN as string | undefined) ?? defaultAuthDomain();
  const projectId = (import.meta.env.VITE_FIREBASE_PROJECT_ID as string | undefined) ?? "border-empires";
  const appId = (import.meta.env.VITE_FIREBASE_APP_ID as string | undefined) ?? "1:979056688511:web:d0af9a130d6eabacf36e4a";
  if (!apiKey || !authDomain || !projectId || !appId) {
    return { firebaseAuth: undefined, googleProvider: undefined, twitchProvider: undefined, discordProvider: undefined, analytics: () => undefined, analyticsConsent: undefined };
  }

  const firebaseConfig: FirebaseOptions = { apiKey, authDomain, projectId, appId };
  const storageBucket = (import.meta.env.VITE_FIREBASE_STORAGE_BUCKET as string | undefined) ?? "border-empires.firebasestorage.app";
  const messagingSenderId = (import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID as string | undefined) ?? "979056688511";
  const measurementId = (import.meta.env.VITE_FIREBASE_MEASUREMENT_ID as string | undefined) ?? "G-8FH65YL4QD";
  if (storageBucket) firebaseConfig.storageBucket = storageBucket;
  if (messagingSenderId) firebaseConfig.messagingSenderId = messagingSenderId;
  if (measurementId) firebaseConfig.measurementId = measurementId;

  const firebaseApp = getApps()[0] ?? initializeApp(firebaseConfig);
  // getAuth eagerly opens an OAuth iframe on iOS. Native email/guest auth
  // needs persistence but no browser resolver (which cannot use capacitor://).
  const firebaseAuth = Capacitor.isNativePlatform()
    ? initializeAuth(firebaseApp, { persistence: [indexedDBLocalPersistence, browserLocalPersistence] })
    : getAuth(firebaseApp);

  // Analytics needs a measurementId and a real browser (IndexedDB + cookies),
  // and runs only once the player consents (client-analytics-consent.ts):
  // nothing is started, and no cookie set, before that. Init can throw in
  // unsupported contexts (some private-browsing modes, the vitest/jsdom test
  // environment); the consent controller then degrades to "no analytics".
  // Staging runs no analytics: it would share the game's measurement id and its .borderempires.com cookies.
  const onStaging = typeof window !== "undefined" && isStagingHostname(window.location.hostname.toLowerCase());
  const analyticsConsent = measurementId && !Capacitor.isNativePlatform() && !onStaging
    ? createAnalyticsConsent({
        start: () => getAnalytics(firebaseApp),
        setCollection: (analytics, enabled) => setAnalyticsCollectionEnabled(analytics, enabled),
        setConsentMode: (granted) => setConsent({ analytics_storage: granted ? "granted" : "denied", ad_storage: "denied", ad_user_data: "denied", ad_personalization: "denied" }),
        forgetDevice: () => deleteInstallations(getInstallations(firebaseApp))
      })
    : undefined;

  return {
    firebaseAuth,
    googleProvider: createGoogleProvider(),
    twitchProvider: createTwitchProvider(),
    discordProvider: createDiscordProvider(),
    analytics: analyticsConsent?.analytics ?? (() => undefined),
    analyticsConsent
  };
};

export const createClientSocketSetup = (
  state: ClientState
): {
  ws: ReturnType<typeof createMultiplexWebSocket>;
  wsUrl: string;
} => {
  const hostname = window.location.hostname.toLowerCase();
  const native = Capacitor.isNativePlatform();
  const isLocalHost = !native && (
    hostname === "localhost" ||
    hostname === "127.0.0.1" ||
    hostname === "0.0.0.0");
  const isStagingHost = isStagingHostname(hostname);

  // Legacy monolith URL — retained for explicit ?backend=legacy / be-backend=legacy
  // overrides only. The legacy `border-empires.fly.dev` Fly app has been retired
  // and no longer resolves; nothing should reach it via the default path.
  const legacyDefault = isLocalHost
    ? `${window.location.protocol === "https:" ? "wss" : "ws"}://127.0.0.1:3001/ws`
    : "wss://border-empires.fly.dev/ws";
  const legacyWsUrl = (import.meta.env.VITE_WS_URL as string | undefined) ?? legacyDefault;

  // Rewrite gateway URL. Every non-local hostname now has a baked default so
  // the prod client (play.borderempires.com) cannot fall through to the dead
  // legacy URL when VITE_GATEWAY_WS_URL is missing from the Vercel build env.
  const gatewayDefault = isLocalHost
    ? `${window.location.protocol === "https:" ? "wss" : "ws"}://127.0.0.1:3101/ws`
    : isStagingHost
      ? "wss://api-staging.borderempires.com/ws"
      : "wss://api.borderempires.com/ws";
  const gatewayWsUrl =
    (import.meta.env.VITE_GATEWAY_WS_URL as string | undefined) ?? gatewayDefault;

  const envDefaultBackendRaw = (import.meta.env.VITE_BACKEND_DEFAULT as string | undefined)?.toLowerCase();
  const envDefaultBackend =
    envDefaultBackendRaw === "gateway" || envDefaultBackendRaw === "legacy" ? envDefaultBackendRaw : undefined;

  // Priority: ?backend= URL param > be-backend cookie > env default.
  const selection = native ? { wsUrl: gatewayWsUrl, backend: "gateway" as const } : selectBackend({
    legacyWsUrl,
    gatewayWsUrl,
    ...(envDefaultBackend ? { envDefaultBackend } : {})
  });
  const { wsUrl, backend } = selection;

  state.localhostDevAetherWall = isLocalHost;
  state.activeBackend = backend;
  state.bridgeDebugWsUrl = wsUrl;
  state.bridgeDebugMode = backend === "gateway" ? "rewrite-gateway" : "legacy-server";
  // A hosted sector (/?sector=<id>, web only) is played on its own server. Only
  // the socket goes there: `wsUrl` stays the main gateway, so every HTTP call
  // derived from it (profile, hosting, reports) still reaches the main API.
  const hostedSectorId = hostedSectorsEnabled(native) ? hostedSectorIdFromSearch(window.location.search) : undefined;
  const storage = safeSessionStorage();
  const hostedSession = hostedSectorId ? readHostedSectorSession(hostedSectorId, storage, isLocalHost) : undefined;
  if (hostedSectorId && !hostedSession) {
    // Opened without going through "Enter" (a bookmark, a new tab): there is no
    // server address to connect to, so fall back to the public sector.
    window.history.replaceState(null, "", "/");
  }
  setActiveHostedSectorSession(hostedSession);
  if (hostedSession) state.bridgeDebugWsUrl = hostedSession.wsUrl;
  const ws = createMultiplexWebSocket(hostedSession?.wsUrl ?? wsUrl);
  if (hostedSession) leaveHostedSectorWhenRefused({ ws, storage, navigate: (path) => window.location.replace(path) });
  return { ws, wsUrl };
};
