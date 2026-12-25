// The hosting service's signed grants, read by the main gateway's own
// verifier: the two halves of POST /cosmetic-grants must agree.
import { describe, expect, it } from "vitest";

import { createHostedCosmeticGrantVerifier } from "../../../realtime-gateway/src/account-cosmetics/hosted-cosmetic-grant-route.js";
import { createHostedCosmeticOwnershipVerifier } from "../../../realtime-gateway/src/account-cosmetics/hosted-cosmetic-ownership-route.js";
import { createHostingHarness } from "../hosting-test-support.js";
import { createCosmeticGrantSigner, createCosmeticOwnershipSigner, createGatewayCosmeticGrants } from "./cosmetic-shop-providers.js";

describe("signed cosmetic grants to the gateway", () => {
  it("posts an instruction the gateway accepts, naming the buyer by uid and the order as its reference", async () => {
    const { ticketPrivateKeyPem, ticketPublicKey } = await createHostingHarness();
    const verify = createHostedCosmeticGrantVerifier(ticketPublicKey);
    const posted: Array<{ url: string; body: string; headers: Record<string, string> }> = [];
    const grants = createGatewayCosmeticGrants({
      gatewayUrl: "https://api.example.test/",
      sign: createCosmeticGrantSigner(ticketPrivateKeyPem, Date.now),
      signOwnership: createCosmeticOwnershipSigner(ticketPrivateKeyPem, Date.now),
      fetchImpl: async (url, init) => {
        posted.push({ url, body: init.body, headers: init.headers });
        return { status: 200, json: async () => ({ ok: true }) };
      }
    });
    await grants.grantProduct("uid-buyer", "title-count", "c-order1");
    await grants.revokeProduct("uid-buyer", "title-count", "c-order1");
    expect(posted.map((p) => p.url)).toEqual(["https://api.example.test/cosmetic-grants", "https://api.example.test/cosmetic-grants"]);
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
      signOwnership: createCosmeticOwnershipSigner(ticketPrivateKeyPem, Date.now),
      fetchImpl: async () => ({ status: 409, json: async () => ({ ok: false, error: "no_player" }) })
    });
    await expect(grants.grantProduct("uid-new", "title-count", "c-order2")).rejects.toThrow(/409: no_player/);
  });

  it("asks the gateway what the account owns with a signed question it accepts, and only that", async () => {
    const { ticketPrivateKeyPem, ticketPublicKey } = await createHostingHarness();
    const verifyQuestion = createHostedCosmeticOwnershipVerifier(ticketPublicKey);
    const verifyGrant = createHostedCosmeticGrantVerifier(ticketPublicKey);
    const posted: Array<{ url: string; body: string; timeoutMs: number }> = [];
    const gateway = createGatewayCosmeticGrants({
      gatewayUrl: "https://api.example.test",
      sign: createCosmeticGrantSigner(ticketPrivateKeyPem, Date.now),
      signOwnership: createCosmeticOwnershipSigner(ticketPrivateKeyPem, Date.now),
      fetchImpl: async (url, init) => {
        posted.push({ url, body: init.body, timeoutMs: init.timeoutMs });
        return { status: 200, json: async () => ({ ok: true, owned: ["crest-nova"] }) };
      }
    });
    expect(await gateway.listOwned("uid-buyer")).toEqual(["crest-nova"]);
    expect(posted[0]?.url).toBe("https://api.example.test/cosmetic-ownership");
    expect(posted[0]?.timeoutMs).toBeLessThanOrEqual(5_000);
    const token = (JSON.parse(posted[0]?.body ?? "{}") as { query: string }).query;
    expect(await verifyQuestion(token)).toEqual({ accountUid: "uid-buyer" });
    // A question can never be replayed as a grant.
    expect(await verifyGrant(token)).toBeUndefined();
  });

  it("throws when the gateway does not answer with a list, so no order is made", async () => {
    const { ticketPrivateKeyPem } = await createHostingHarness();
    const answers = [
      { status: 401, body: { ok: false, error: "bad_signature" } },
      { status: 200, body: { ok: true } },
      { status: 200, body: "<html>" }
    ];
    for (const answer of answers) {
      const gateway = createGatewayCosmeticGrants({
        gatewayUrl: "https://api.example.test",
        sign: createCosmeticGrantSigner(ticketPrivateKeyPem, Date.now),
        signOwnership: createCosmeticOwnershipSigner(ticketPrivateKeyPem, Date.now),
        fetchImpl: async () => ({ status: answer.status, json: async () => answer.body })
      });
      await expect(gateway.listOwned("uid-buyer")).rejects.toThrow(/ownership lookup/);
    }
  });
});
