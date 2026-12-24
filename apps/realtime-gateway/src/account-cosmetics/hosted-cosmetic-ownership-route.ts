// POST /cosmetic-ownership (HOSTED_COSMETIC_OWNERSHIP_PATH): the hosting
// service asks what an account already owns before it takes payment (owner
// decision 2026-12-23, docs/cosmetics.md "The shop"), so a look found in a
// waystation is never sold again and a set charges only for missing pieces.
//
// The same channel and trust as POST /cosmetic-grants: the body is a question
// signed with the hosting service's ticket key, under its own audience, and
// the account is named by sign-in uid and resolved through the auth bindings
// exactly as a grant is. It reads and changes nothing else. An account that
// has never played here owns nothing; a grant to it would wait (409) anyway.
import {
  HOSTED_COSMETIC_OWNERSHIP_AUDIENCE,
  HOSTED_COSMETIC_OWNERSHIP_PATH,
  parseCosmeticOwnershipQuery,
  type CosmeticOwnershipQuery
} from "@border-empires/shared";
import type { FastifyInstance } from "fastify";

import type { AccountCosmeticsService } from "./account-cosmetics-service.js";
import { createHostedSignedTokenVerifier } from "./hosted-signed-token.js";

/** The hosting service signs a question for one minute; a little slack for clocks. */
const MAX_AGE_SECONDS = 120;

export type HostedCosmeticOwnershipVerifier = (token: unknown) => Promise<CosmeticOwnershipQuery | undefined>;

export const createHostedCosmeticOwnershipVerifier = (publicKeyBase64: string, options: { now?: () => number } = {}): HostedCosmeticOwnershipVerifier => {
  const verify = createHostedSignedTokenVerifier(publicKeyBase64, { audience: HOSTED_COSMETIC_OWNERSHIP_AUDIENCE, maxAgeSeconds: MAX_AGE_SECONDS, ...options });
  return async (token) => {
    const payload = await verify(token);
    return payload ? parseCosmeticOwnershipQuery(payload.query) : undefined;
  };
};

export type HostedCosmeticOwnershipRouteDeps = {
  verify: HostedCosmeticOwnershipVerifier;
  cosmetics: Pick<AccountCosmeticsService, "ownedBy">;
  playerIdFor: (authUid: string) => Promise<string | undefined>;
  onEvent: (event: "hosted_cosmetic_ownership_rejected", details: Record<string, unknown>) => void;
};

export const registerHostedCosmeticOwnershipRoute = (app: FastifyInstance, deps: HostedCosmeticOwnershipRouteDeps): void => {
  app.post(HOSTED_COSMETIC_OWNERSHIP_PATH, async (request, reply) => {
    const query = await deps.verify((request.body as { query?: unknown } | undefined)?.query);
    if (!query) {
      deps.onEvent("hosted_cosmetic_ownership_rejected", { reason: "bad_signature" });
      return reply.code(401).send({ ok: false, error: "bad_signature" });
    }
    const playerId = await deps.playerIdFor(query.accountUid);
    return { ok: true, owned: playerId ? await deps.cosmetics.ownedBy(playerId) : [] };
  });
};
