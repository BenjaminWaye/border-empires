import { GoogleAuthProvider, OAuthProvider } from "firebase/auth";

// Provider ids as configured in the Firebase console (client-auth-flow-sso.ts
// re-exports them). Kept here, free of app wiring, so small pages such as
// native-signin.html can build the same providers without the game client.
export const TWITCH_PROVIDER_ID = "oidc.twitch";
export const DISCORD_PROVIDER_ID = "oidc.discord";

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
