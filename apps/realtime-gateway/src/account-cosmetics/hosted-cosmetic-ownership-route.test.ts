import {
  HOSTED_COSMETIC_GRANT_AUDIENCE,
  HOSTED_COSMETIC_OWNERSHIP_AUDIENCE,
  HOSTED_SECTOR_TICKET_ISSUER
} from "@border-empires/shared";
import Fastify from "fastify";
import { exportSPKI, generateKeyPair, SignJWT } from "jose";
import { describe, expect, it } from "vitest";

import { createAccountCosmeticsService } from "./account-cosmetics-service.js";
import { InMemoryAccountCosmeticsStore } from "./account-cosmetics-store.js";
import { createHostedCosmeticGrantVerifier, registerHostedCosmeticGrantRoute } from "./hosted-cosmetic-grant-route.js";
import { createHostedCosmeticOwnershipVerifier } from "./hosted-cosmetic-ownership-route.js";

const sign = (privateKey: CryptoKey, claims: Record<string, unknown>, audience: string, ttlSeconds = 60) =>
  new SignJWT(claims).setProtectedHeader({ alg: "EdDSA" }).setIssuer(HOSTED_SECTOR_TICKET_ISSUER).setAudience(audience)
    .setIssuedAt().setExpirationTime(Math.floor(Date.now() / 1000) + ttlSeconds).sign(privateKey);

// The buyer signed in again on a new device: their uid is bound to an older player id.
const BINDINGS = new Map([["uid-buyer", "player-7"]]);

const setup = async () => {
  const pair = await generateKeyPair("EdDSA", { crv: "Ed25519" });
  const publicKeyBase64 = (await exportSPKI(pair.publicKey)).replace(/-----[A-Z ]+-----/g, "").replace(/\s+/g, "");
  const store = new InMemoryAccountCosmeticsStore();
  const cosmetics = createAccountCosmeticsService({ store, broadcastToAll: () => undefined, sendToPlayer: () => undefined, now: () => 1_000 });
  const events: string[] = [];
  const app = Fastify();
  registerHostedCosmeticGrantRoute(app, {
    verify: createHostedCosmeticGrantVerifier(publicKeyBase64),
    verifyOwnership: createHostedCosmeticOwnershipVerifier(publicKeyBase64),
    cosmetics,
    playerIdFor: async (uid) => BINDINGS.get(uid),
    onEvent: (event) => { events.push(event); }
  });
  const ask = async (query: unknown) => app.inject({ method: "POST", url: "/cosmetic-ownership", payload: { query } });
  const question = (accountUid: string, audience = HOSTED_COSMETIC_OWNERSHIP_AUDIENCE) => sign(pair.privateKey, { query: { accountUid } }, audience);
  return { app, privateKey: pair.privateKey, store, events, ask, question };
};

describe("POST /cosmetic-ownership", () => {
  it("answers what the player the uid is bound to owns, however it came, without changing anything", async () => {
    const h = await setup();
    await h.store.grant("player-7", "crest-nova", "waystation:w-1");
    await h.store.grant("player-7", "flag-void-legion", "waystation:w-2");
    const reply = await h.ask(await h.question("uid-buyer"));
    expect(reply.statusCode).toBe(200);
    expect(reply.json()).toEqual({ ok: true, owned: ["crest-nova", "flag-void-legion"] });
    expect(await h.store.listOwned("player-7")).toEqual(["crest-nova", "flag-void-legion"]);
    expect(h.events).toEqual([]);
  });

  it("answers that an account that never played here owns nothing", async () => {
    const h = await setup();
    const reply = await h.ask(await h.question("uid-stranger"));
    expect(reply.statusCode).toBe(200);
    expect(reply.json()).toEqual({ ok: true, owned: [] });
  });

  it("refuses an unsigned, foreign-key, wrong-audience, expired or malformed question", async () => {
    const h = await setup();
    await h.store.grant("player-7", "crest-nova", "waystation:w-1");
    const other = await generateKeyPair("EdDSA", { crv: "Ed25519" });
    const refused = [
      undefined,
      { accountUid: "uid-buyer" },
      "not-a-token",
      await sign(other.privateKey, { query: { accountUid: "uid-buyer" } }, HOSTED_COSMETIC_OWNERSHIP_AUDIENCE),
      // A signed grant instruction never passes for a question, nor a question for a grant.
      await h.question("uid-buyer", HOSTED_COSMETIC_GRANT_AUDIENCE),
      await sign(h.privateKey, { query: { accountUid: "uid-buyer" } }, HOSTED_COSMETIC_OWNERSHIP_AUDIENCE, -120),
      await sign(h.privateKey, { query: { accountUid: "" } }, HOSTED_COSMETIC_OWNERSHIP_AUDIENCE)
    ];
    for (const query of refused) {
      const reply = await h.ask(query);
      expect(reply.statusCode).toBe(401);
      expect(reply.json()).toEqual({ ok: false, error: "bad_signature" });
    }
    expect(h.events).toEqual(refused.map(() => "hosted_cosmetic_ownership_rejected"));
  });

  it("never takes a signed question as a grant instruction", async () => {
    const h = await setup();
    const question = await sign(h.privateKey, { instruction: { action: "grant", accountUid: "uid-buyer", productId: "crest-nova", grantRef: "c-x" } }, HOSTED_COSMETIC_OWNERSHIP_AUDIENCE);
    const reply = await h.app.inject({ method: "POST", url: "/cosmetic-grants", payload: { instruction: question } });
    expect(reply.statusCode).toBe(401);
    expect(await h.store.listOwned("player-7")).toEqual([]);
  });
});
