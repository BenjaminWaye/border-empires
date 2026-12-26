import { HOSTED_COSMETIC_GRANT_AUDIENCE, HOSTED_GALAXY_CREDIT_AUDIENCE, HOSTED_SECTOR_TICKET_ISSUER } from "@border-empires/shared";
import Fastify from "fastify";
import { exportSPKI, generateKeyPair, SignJWT } from "jose";
import { describe, expect, it } from "vitest";

import { createAccountCosmeticsService } from "./account-cosmetics-service.js";
import { InMemoryAccountCosmeticsStore } from "./account-cosmetics-store.js";
import { createHostedCosmeticGrantVerifier, registerHostedCosmeticGrantRoute } from "./hosted-cosmetic-grant-route.js";
import { createHostedCosmeticOwnershipVerifier } from "./hosted-cosmetic-ownership-route.js";

const sign = (privateKey: CryptoKey, instruction: unknown, audience = HOSTED_COSMETIC_GRANT_AUDIENCE) =>
  new SignJWT({ instruction }).setProtectedHeader({ alg: "EdDSA" }).setIssuer(HOSTED_SECTOR_TICKET_ISSUER).setAudience(audience)
    .setIssuedAt().setExpirationTime(Math.floor(Date.now() / 1000) + 600).sign(privateKey);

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
  const post = async (instruction: unknown) =>
    app.inject({ method: "POST", url: "/cosmetic-grants", payload: { instruction } });
  return { privateKey: pair.privateKey, store, events, post };
};

const GRANT = { action: "grant", accountUid: "uid-buyer", productId: "title-count", grantRef: "c-order1" } as const;

describe("POST /cosmetic-grants", () => {
  it("grants the product to the player the uid is bound to, not to the uid", async () => {
    const h = await setup();
    const reply = await h.post(await sign(h.privateKey, GRANT));
    expect(reply.statusCode).toBe(200);
    expect(await h.store.listOwned("player-7")).toEqual(["flag-high-noble", "ancillaries-lancet-guard"]);
    expect(await h.store.listOwned("uid-buyer")).toEqual([]);
  });

  it("takes back only what the order granted", async () => {
    const h = await setup();
    await h.store.grant("player-7", "flag-high-noble", "admin");
    await h.post(await sign(h.privateKey, GRANT));
    const reply = await h.post(await sign(h.privateKey, { ...GRANT, action: "revoke" }));
    expect(reply.statusCode).toBe(200);
    expect(await h.store.listOwned("player-7")).toEqual(["flag-high-noble"]);
  });

  it("refuses an unsigned, foreign-key or wrong-audience instruction", async () => {
    const h = await setup();
    const other = await generateKeyPair("EdDSA", { crv: "Ed25519" });
    expect((await h.post(GRANT)).statusCode).toBe(401);
    expect((await h.post(await sign(other.privateKey, GRANT))).statusCode).toBe(401);
    expect((await h.post(await sign(h.privateKey, GRANT, HOSTED_GALAXY_CREDIT_AUDIENCE))).statusCode).toBe(401);
    expect(await h.store.listOwned("player-7")).toEqual([]);
    expect(h.events).toEqual(["hosted_cosmetic_grant_rejected", "hosted_cosmetic_grant_rejected", "hosted_cosmetic_grant_rejected"]);
  });

  it("answers 409 for an account that has never played here, so the hosting service retries", async () => {
    const h = await setup();
    const reply = await h.post(await sign(h.privateKey, { ...GRANT, accountUid: "uid-stranger" }));
    expect(reply.statusCode).toBe(409);
    expect(reply.json()).toEqual({ ok: false, error: "no_player" });
  });
});
