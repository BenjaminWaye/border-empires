// Settings for the web shop (cosmetic-shop/): the game gateway that hands
// cosmetics over, and a local-only way to "send" emails without Resend.

export type ShopGatewayEnv = { url: string };

/**
 * The main game gateway's base URL. Without it the shop stays shut, since
 * nothing paid for could be handed over. Instructions to it are signed with
 * the ticket key, which the gateway checks with HOSTED_GALAXY_CREDIT_PUBLIC_KEY;
 * no admin token is given to this service. HTTPS, except to this machine for
 * local runs.
 */
export const parseShopGatewayEnv = (env: NodeJS.ProcessEnv): ShopGatewayEnv | undefined => {
  const url = (env.HOSTING_GATEWAY_URL ?? "").trim().replace(/\/+$/, "");
  // An earlier draft of the shop took the gateway's root admin token; refuse it so it is not left lying here.
  if ((env.HOSTING_GATEWAY_ADMIN_TOKEN ?? "").trim()) throw new Error("HOSTING_GATEWAY_ADMIN_TOKEN is no longer used: remove it (grants are signed with the ticket key)");
  if (!url) return undefined;
  if (!/^https:\/\/[^/\s]+$/.test(url) && !/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(url)) {
    throw new Error("HOSTING_GATEWAY_URL must be an https origin, or http to 127.0.0.1 or localhost");
  }
  return { url };
};

/**
 * HOSTING_EMAIL_LOG=1: emails are written to the log and counted as sent, so a
 * local run can go through a whole purchase. Refused in production, where a
 * confirmation that was never sent must not count as sent.
 */
export const parseEmailLogOnly = (env: NodeJS.ProcessEnv): boolean => {
  if (env.HOSTING_EMAIL_LOG !== "1") return false;
  if ((env.NODE_ENV ?? "").toLowerCase() === "production") throw new Error("HOSTING_EMAIL_LOG=1 is not allowed in production");
  if ((env.HOSTING_EMAIL_RESEND_API_KEY ?? "").trim()) throw new Error("HOSTING_EMAIL_LOG=1 and HOSTING_EMAIL_RESEND_API_KEY cannot both be set");
  return true;
};
