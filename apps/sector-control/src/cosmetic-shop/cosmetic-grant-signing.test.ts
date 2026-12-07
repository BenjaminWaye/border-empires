// The hosting service's signed grants, read by the main gateway's own
// verifier: the two halves of POST /hosting/cosmetic-grants must agree.
import { describe, expect, it } from "vitest";

import { createHostedCosmeticGrantVerifier } from "../../../realtime-gateway/src/account-cosmetics/hosted-cosmetic-grant-route.js";
import { createHostingHarness } from "../hosting-test-support.js";
import { createCosmeticGrantSigner, createGatewayCosmeticGrants } from "./cosmetic-shop-providers.js";

describe("signed cosmetic grants to the gateway", () => {
  it("posts an instruction the gateway accepts, naming the buyer by uid and the order as its reference", async () => {
    const { ticketPrivateKeyPem, ticketPublicKey } = await createHostingHarness();
    const verify = createHostedCosmeticGrantVerifier(ticketPublicKey);
    const posted: Array<{ url: string; body: string; headers: Record<string, string> }> = [];
    const grants = createGatewayCosmeticGrants({
      gatewayUrl: "https://api.example.test/",
      sign: createCosmeticGrantSigner(ticketPrivateKeyPem, Date.now),
      fetchImpl: async (url, init) => {
        posted.push({ url, body: init.body, headers: init.headers });
        return { status: 200, json: async () => ({ ok: true }) };
      }
    });
    await grants.grantProduct("uid-buyer", "title-count", "c-order1");
    await grants.revokeProduct("uid-buyer", "title-count", "c-order1");
    expect(posted.map((p) => p.url)).toEqual(["https://api.example.test/hosting/cosmetic-grants", "https://api.example.test/hosting/cosmetic-grants"]);
    // No admin token travels with it.
    expect(posted[0]?.headers.authorization).toBeUndefined();
    const instructions = await Promise.all(posted.map((p) => verify((JSON.parse(p.body) as { instruction: string }).instruction)));
    expect(instructions).toEqual([
      { action: "grant", accountUid: "uid-buyer", productId: "title-count", grantRef: "c-order1" },
      { action: "revoke", accountUid: "uid-buyer", productId: "title-count", grantRef: "c-order1" }
    ]);
  });

  it("throws when the gateway does not confirm, so the reconciler retries", async () => {
    const { ticketPrivateKeyPem } = await createHostingHarness();
    const grants = createGatewayCosmeticGrants({
      gatewayUrl: "https://api.example.test",
      sign: createCosmeticGrantSigner(ticketPrivateKeyPem, Date.now),
      fetchImpl: async () => ({ status: 409, json: async () => ({ ok: false, error: "no_player" }) })
    });
    await expect(grants.grantProduct("uid-new", "title-count", "c-order2")).rejects.toThrow(/409: no_player/);
  });
});
