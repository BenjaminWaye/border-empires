// POST /cosmetic-grants (HOSTED_COSMETIC_GRANT_PATH): the hosting service hands over, or takes back,
// what a web-shop order bought (docs/hosted-sectors-plan.md, step 8e).
//
// The body is an instruction signed with the hosting service's ticket key,
// checked against its public half (HOSTED_GALAXY_CREDIT_PUBLIC_KEY), so the
// hosting service needs no admin token and can do nothing else here. The buyer
// is named by sign-in uid and resolved to this server's player id through the
// auth bindings: a player who signed in again on a new device is the same
// player, under an id that is not their uid. Granting is idempotent by order
// id, and a revoke takes back only what that order granted.
import {
  HOSTED_COSMETIC_GRANT_AUDIENCE,
  HOSTED_COSMETIC_GRANT_PATH,
  parseCosmeticGrantInstruction,
  type CosmeticGrantInstruction
} from "@border-empires/shared";
import type { FastifyInstance } from "fastify";

import type { AccountCosmeticsService } from "./account-cosmetics-service.js";
import { registerHostedCosmeticOwnershipRoute, type HostedCosmeticOwnershipVerifier } from "./hosted-cosmetic-ownership-route.js";
import { createHostedSignedTokenVerifier } from "./hosted-signed-token.js";

const MAX_AGE_SECONDS = 3_600;

export type HostedCosmeticGrantVerifier = (token: unknown) => Promise<CosmeticGrantInstruction | undefined>;

/** The key is base64 of the SPKI DER, as HOSTED_GALAXY_CREDIT_PUBLIC_KEY holds it. */
export const createHostedCosmeticGrantVerifier = (publicKeyBase64: string, options: { now?: () => number } = {}): HostedCosmeticGrantVerifier => {
  const verify = createHostedSignedTokenVerifier(publicKeyBase64, { audience: HOSTED_COSMETIC_GRANT_AUDIENCE, maxAgeSeconds: MAX_AGE_SECONDS, ...options });
  return async (token) => {
    const payload = await verify(token);
    return payload ? parseCosmeticGrantInstruction(payload.instruction) : undefined;
  };
};

export type HostedCosmeticGrantRouteDeps = {
  verify: HostedCosmeticGrantVerifier;
  /** The read-only twin: what the account owns, asked before the shop takes payment (hosted-cosmetic-ownership-route.ts). */
  verifyOwnership: HostedCosmeticOwnershipVerifier;
  cosmetics: Pick<AccountCosmeticsService, "grantProduct" | "revokeProduct" | "ownedBy">;
  /** This server's player id for a sign-in uid, if the account has played here. */
  playerIdFor: (authUid: string) => Promise<string | undefined>;
  /** Every refusal and every change is logged. */
  onEvent: (
    event: "hosted_cosmetic_grant_rejected" | "hosted_cosmetic_grant_applied" | "hosted_cosmetic_ownership_rejected",
    details: Record<string, unknown>
  ) => void;
};

export const registerHostedCosmeticGrantRoute = (app: FastifyInstance, deps: HostedCosmeticGrantRouteDeps): void => {
  registerHostedCosmeticOwnershipRoute(app, { verify: deps.verifyOwnership, cosmetics: deps.cosmetics, playerIdFor: deps.playerIdFor, onEvent: deps.onEvent });
  app.post(HOSTED_COSMETIC_GRANT_PATH, async (request, reply) => {
    const instruction = await deps.verify((request.body as { instruction?: unknown } | undefined)?.instruction);
    if (!instruction) {
      deps.onEvent("hosted_cosmetic_grant_rejected", { reason: "bad_signature" });
      return reply.code(401).send({ ok: false, error: "bad_signature" });
    }
    const { action, accountUid, productId, grantRef } = instruction;
    const playerId = await deps.playerIdFor(accountUid);
    // Not an error the hosting service can fix by itself: it retries, and refunds if this lasts.
    if (!playerId) {
      deps.onEvent("hosted_cosmetic_grant_rejected", { reason: "no_player", action, grantRef });
      return reply.code(409).send({ ok: false, error: "no_player" });
    }
    const outcome = action === "grant"
      ? await deps.cosmetics.grantProduct(playerId, productId, grantRef)
      : await deps.cosmetics.revokeProduct(playerId, productId, grantRef);
    if (!outcome.ok) {
      deps.onEvent("hosted_cosmetic_grant_rejected", { reason: outcome.error, action, grantRef });
      return reply.code(400).send({ ok: false, error: outcome.error });
    }
    deps.onEvent("hosted_cosmetic_grant_applied", { action, playerId, productId, grantRef });
    return { ok: true };
  });
};
