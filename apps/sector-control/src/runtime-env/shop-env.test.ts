import { describe, expect, it } from "vitest";

import { parseEmailLogOnly, parseShopGatewayEnv } from "./shop-env.js";

describe("web shop settings", () => {
  it("takes the gateway's https origin, or a local http one, and no admin token", () => {
    expect(parseShopGatewayEnv({})).toBeUndefined();
    expect(parseShopGatewayEnv({ HOSTING_GATEWAY_URL: "https://api.example.test/" })).toEqual({ url: "https://api.example.test" });
    expect(parseShopGatewayEnv({ HOSTING_GATEWAY_URL: "http://127.0.0.1:3299" })).toEqual({ url: "http://127.0.0.1:3299" });
    expect(() => parseShopGatewayEnv({ HOSTING_GATEWAY_URL: "http://api.example.test" })).toThrow(/https/);
    expect(() => parseShopGatewayEnv({ HOSTING_GATEWAY_URL: "https://api.example.test", HOSTING_GATEWAY_ADMIN_TOKEN: "root" })).toThrow(/no longer used/);
  });

  it("logs emails instead of sending them only outside production and without a Resend key", () => {
    expect(parseEmailLogOnly({})).toBe(false);
    expect(parseEmailLogOnly({ HOSTING_EMAIL_LOG: "1" })).toBe(true);
    expect(() => parseEmailLogOnly({ HOSTING_EMAIL_LOG: "1", NODE_ENV: "production" })).toThrow(/production/);
    expect(() => parseEmailLogOnly({ HOSTING_EMAIL_LOG: "1", HOSTING_EMAIL_RESEND_API_KEY: "re_x" })).toThrow(/cannot both/);
  });
});
