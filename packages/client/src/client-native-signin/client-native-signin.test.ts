import { describe, expect, it } from "vitest";
import { nativeSigninCallbackFields, nativeSigninCallbackUrl, nativeSigninErrorMessage, parseNativeSigninRequest } from "./client-native-signin.js";

const STATE = "abcdefghijklmnop0123_-";

describe("parseNativeSigninRequest", () => {
  it("accepts each provider the web game offers", () => {
    for (const provider of ["google.com", "apple.com", "oidc.twitch", "oidc.discord"]) {
      expect(parseNativeSigninRequest(`?provider=${provider}&port=49152&state=${STATE}`)).toEqual({ provider, port: 49152, state: STATE });
    }
  });

  it("refuses unknown providers, bad ports and weak states", () => {
    expect(parseNativeSigninRequest(`?provider=password&port=49152&state=${STATE}`)).toBeUndefined();
    expect(parseNativeSigninRequest(`?provider=google.com&port=80&state=${STATE}`)).toBeUndefined();
    expect(parseNativeSigninRequest(`?provider=google.com&port=70000&state=${STATE}`)).toBeUndefined();
    expect(parseNativeSigninRequest(`?provider=google.com&port=49152.5&state=${STATE}`)).toBeUndefined();
    expect(parseNativeSigninRequest("?provider=google.com&port=49152&state=short")).toBeUndefined();
    expect(parseNativeSigninRequest(`?provider=google.com&port=49152&state=${STATE}%2F..`)).toBeUndefined();
    expect(parseNativeSigninRequest("")).toBeUndefined();
  });
});

describe("nativeSigninCallbackUrl", () => {
  it("posts the session to loopback only, never in the URL", () => {
    const request = { provider: "google.com" as const, port: 49152, state: STATE };
    const url = new URL(nativeSigninCallbackUrl(request));
    expect(url.origin).toBe("http://127.0.0.1:49152");
    expect(url.pathname).toBe("/callback");
    expect(url.search + url.hash).toBe("");
    expect(nativeSigninCallbackFields(request, "r/t+=&x")).toEqual({ state: STATE, refresh_token: "r/t+=&x" });
  });
});

describe("nativeSigninErrorMessage", () => {
  it("matches the web game's account-exists copy and names cancellations", () => {
    expect(nativeSigninErrorMessage({ code: "auth/account-exists-with-different-credential" }, "Twitch")).toBe(
      "That Twitch account's email is already used by another sign-in method. Sign in the way you did before."
    );
    expect(nativeSigninErrorMessage({ code: "auth/popup-closed-by-user" }, "Google")).toBe("Sign-in cancelled. Try again when you're ready.");
    expect(nativeSigninErrorMessage(new Error("x"), "Discord")).toBe("Discord sign-in failed. Try again.");
  });
});
