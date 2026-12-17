// The browser half of the desktop/native app's provider sign-in. The app
// (apps/godot-client, scripts/flow_sso.gd) listens on a loopback port, opens
// /native-signin.html?provider=…&port=…&state=… in the system browser, and
// this page runs the same Firebase popup sign-in the web game uses. The
// session then goes back to the app on 127.0.0.1 only (RFC 8252 loopback
// redirect) as a form POST: it is never in a URL, so it is not in the
// address bar, browser history or a Referer, even when the app has stopped
// listening. The app checks the state it chose and this page's Origin.

export const NATIVE_SIGNIN_PROVIDERS = ["google.com", "apple.com", "oidc.twitch", "oidc.discord"] as const;
export type NativeSigninProvider = (typeof NATIVE_SIGNIN_PROVIDERS)[number];

export type NativeSigninRequest = { provider: NativeSigninProvider; port: number; state: string };

export const NATIVE_SIGNIN_LABELS: Record<NativeSigninProvider, "Google" | "Apple" | "Twitch" | "Discord"> = {
  "google.com": "Google",
  "apple.com": "Apple",
  "oidc.twitch": "Twitch",
  "oidc.discord": "Discord"
};

const STATE_PATTERN = /^[A-Za-z0-9_-]{16,128}$/;

const isProvider = (value: string): value is NativeSigninProvider =>
  (NATIVE_SIGNIN_PROVIDERS as readonly string[]).includes(value);

/** The app's request, or undefined when any part is missing or malformed. */
export const parseNativeSigninRequest = (search: string): NativeSigninRequest | undefined => {
  const params = new URLSearchParams(search);
  const provider = params.get("provider") ?? "";
  const portText = params.get("port") ?? "";
  const state = params.get("state") ?? "";
  if (!isProvider(provider) || !/^\d{4,5}$/.test(portText) || !STATE_PATTERN.test(state)) return undefined;
  const port = Number(portText);
  if (port < 1024 || port > 65535) return undefined;
  return { provider, port, state };
};

/** Where the session goes: the app's own loopback listener, never another host. */
export const nativeSigninCallbackUrl = (request: NativeSigninRequest): string => `http://127.0.0.1:${request.port}/callback`;

/** The fields posted to the listener. */
export const nativeSigninCallbackFields = (request: NativeSigninRequest, refreshToken: string): Record<string, string> => ({
  state: request.state,
  refresh_token: refreshToken
});

const errorCode = (error: unknown): string =>
  typeof error === "object" && error !== null && typeof (error as { code?: unknown }).code === "string" ? (error as { code: string }).code : "";

/** What the page says when the popup does not end in a session (same copy as the web game where it has one). */
export const nativeSigninErrorMessage = (error: unknown, label: string): string => {
  const code = errorCode(error);
  if (code === "auth/account-exists-with-different-credential") {
    return `That ${label} account's email is already used by another sign-in method. Sign in the way you did before.`;
  }
  if (code === "auth/popup-closed-by-user" || code === "auth/cancelled-popup-request") return "Sign-in cancelled. Try again when you're ready.";
  if (code === "auth/popup-blocked") return "Your browser blocked the sign-in window. Allow pop-ups for this page and try again.";
  return `${label} sign-in failed. Try again.`;
};
