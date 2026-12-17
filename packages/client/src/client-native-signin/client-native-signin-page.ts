import { getApps, initializeApp } from "firebase/app";
import { browserPopupRedirectResolver, inMemoryPersistence, initializeAuth, OAuthProvider, signInWithPopup, type AuthProvider } from "firebase/auth";
import { createDiscordProvider, createGoogleProvider, createTwitchProvider } from "../client-app-runtime-env/client-auth-providers.js";
import { NATIVE_SIGNIN_LABELS, nativeSigninCallbackFields, nativeSigninCallbackUrl, nativeSigninErrorMessage, parseNativeSigninRequest, type NativeSigninProvider } from "./client-native-signin.js";

// Authentication only: no telemetry, analytics or game socket. The session is
// kept in memory, so the browser keeps nothing once it is handed to the app.
const app = getApps()[0] ?? initializeApp({
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY ?? "AIzaSyCJP6fuxWLAHykFOTWDyxnkaNVnVAlNX8g",
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN ?? (["play.borderempires.com", "staging.borderempires.com"].includes(location.hostname) ? location.hostname : "border-empires.firebaseapp.com"),
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID ?? "border-empires",
  appId: import.meta.env.VITE_FIREBASE_APP_ID ?? "1:979056688511:web:d0af9a130d6eabacf36e4a"
});
// The popup must open straight from the click, so nothing is awaited before it.
const auth = initializeAuth(app, { persistence: inMemoryPersistence, popupRedirectResolver: browserPopupRedirectResolver });

const providerFor = (id: NativeSigninProvider): AuthProvider => {
  switch (id) {
    case "google.com":
      return createGoogleProvider();
    case "oidc.twitch":
      return createTwitchProvider();
    case "oidc.discord":
      return createDiscordProvider();
    case "apple.com": {
      const provider = new OAuthProvider("apple.com");
      provider.addScope("email");
      provider.addScope("name");
      return provider;
    }
  }
};

const status = document.querySelector<HTMLElement>("#native-signin-status")!;
const button = document.querySelector<HTMLButtonElement>("#native-signin-go")!;
// Never inside another site's frame (no click-jacking the hand-off).
const framed = window.top !== window.self;
const request = framed ? undefined : parseNativeSigninRequest(location.search);

// A form POST keeps the session out of every URL (see client-native-signin.ts).
const handOff = (target: NonNullable<typeof request>, refreshToken: string): void => {
  const form = document.createElement("form");
  form.method = "POST";
  form.action = nativeSigninCallbackUrl(target);
  for (const [name, value] of Object.entries(nativeSigninCallbackFields(target, refreshToken))) {
    const input = document.createElement("input");
    input.type = "hidden";
    input.name = name;
    input.value = value;
    form.append(input);
  }
  document.body.append(form);
  form.submit();
};

if (!request) {
  button.hidden = true;
  status.textContent = "This link didn’t come from the Border Empires app. Start sign-in from the app.";
} else {
  const label = NATIVE_SIGNIN_LABELS[request.provider];
  button.textContent = `Continue with ${label}`;
  status.textContent = `Continue only if you just chose ${label} in the Border Empires app on this device.`;
  // A popup needs the player's click; opening it on load gets it blocked.
  button.onclick = async () => {
    button.disabled = true;
    status.textContent = `Signing in with ${label}...`;
    try {
      const credential = await signInWithPopup(auth, providerFor(request.provider));
      status.textContent = "Signed in. Returning to the app...";
      handOff(request, credential.user.refreshToken);
    } catch (error) {
      button.disabled = false;
      status.textContent = nativeSigninErrorMessage(error, label);
    }
  };
}
