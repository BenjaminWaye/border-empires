import { describe, expect, it } from "vitest";
import { createDiscordProvider, createGoogleProvider, createTwitchProvider } from "./client-app-runtime-env.js";

describe("createGoogleProvider", () => {
  it("always shows the account picker, so Switch account can reach another Google account", () => {
    expect(createGoogleProvider().getCustomParameters()).toEqual({ prompt: "select_account" });
  });
});

describe("createTwitchProvider", () => {
  it("targets the oidc.twitch provider and asks Twitch for the email claim", () => {
    const provider = createTwitchProvider();
    expect(provider.providerId).toBe("oidc.twitch");
    expect(provider.getScopes()).toEqual(expect.arrayContaining(["openid", "user:read:email"]));
    const claims = JSON.parse(String(provider.getCustomParameters().claims)) as { id_token: Record<string, null> };
    expect(Object.keys(claims.id_token)).toEqual(expect.arrayContaining(["email", "email_verified"]));
  });
});

describe("createDiscordProvider", () => {
  it("targets the oidc.discord provider and asks for the email scope", () => {
    const provider = createDiscordProvider();
    expect(provider.providerId).toBe("oidc.discord");
    expect(provider.getScopes()).toEqual(expect.arrayContaining(["openid", "identify", "email"]));
  });
});
