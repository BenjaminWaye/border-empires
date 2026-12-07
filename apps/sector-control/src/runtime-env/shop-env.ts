// Settings for the web shop (cosmetic-shop/): the game gateway that hands
// cosmetics over, and a local-only way to "send" emails without Resend.

export type ShopGatewayEnv = { url: string; adminToken: string };

/**
 * The game gateway's base URL and ADMIN_API_TOKEN. Both or neither: without
 * them the shop stays shut, since nothing paid for could be handed over.
 * HTTPS, except to this machine for local runs: the request carries the token.
 */
export const parseShopGatewayEnv = (env: NodeJS.ProcessEnv): ShopGatewayEnv | undefined => {
  const url = (env.HOSTING_GATEWAY_URL ?? "").trim().replace(/\/+$/, "");
  const adminToken = (env.HOSTING_GATEWAY_ADMIN_TOKEN ?? "").trim();
  if (!url && !adminToken) return undefined;
  if (!url || !adminToken) throw new Error("HOSTING_GATEWAY_URL and HOSTING_GATEWAY_ADMIN_TOKEN must be set together");
  if (!/^https:\/\/[^/\s]+$/.test(url) && !/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(url)) {
    throw new Error("HOSTING_GATEWAY_URL must be an https origin, or http to 127.0.0.1 or localhost");
  }
  return { url, adminToken };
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
