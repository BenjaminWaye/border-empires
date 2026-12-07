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
  HOSTED_SECTOR_TICKET_ALGORITHM,
  HOSTED_SECTOR_TICKET_ISSUER,
  parseCosmeticGrantInstruction,
  type CosmeticGrantInstruction
} from "@border-empires/shared";
import type { FastifyInstance } from "fastify";
import { importSPKI, jwtVerify } from "jose";

import type { AccountCosmeticsService } from "./account-cosmetics-service.js";

const MAX_AGE_SECONDS = 3_600;
const CLOCK_TOLERANCE_SECONDS = 30;

export type HostedCosmeticGrantVerifier = (token: unknown) => Promise<CosmeticGrantInstruction | undefined>;

/** The key is base64 of the SPKI DER, as HOSTED_GALAXY_CREDIT_PUBLIC_KEY holds it. */
export const createHostedCosmeticGrantVerifier = (publicKeyBase64: string, options: { now?: () => number } = {}): HostedCosmeticGrantVerifier => {
  const key = importSPKI(`-----BEGIN PUBLIC KEY-----\n${publicKeyBase64.replace(/\s+/g, "")}\n-----END PUBLIC KEY-----`, HOSTED_SECTOR_TICKET_ALGORITHM);
  key.catch(() => undefined);
  return async (token) => {
    if (typeof token !== "string" || token.length > 8_000) return undefined;
    try {
      const { payload } = await jwtVerify(token, await key, {
        algorithms: [HOSTED_SECTOR_TICKET_ALGORITHM],
        issuer: HOSTED_SECTOR_TICKET_ISSUER,
        audience: HOSTED_COSMETIC_GRANT_AUDIENCE,
        requiredClaims: ["exp", "iat"],
        maxTokenAge: MAX_AGE_SECONDS,
        clockTolerance: CLOCK_TOLERANCE_SECONDS,
        ...(options.now ? { currentDate: new Date(options.now()) } : {})
      });
      return parseCosmeticGrantInstruction(payload.instruction);
    } catch {
      return undefined;
    }
  };
};

export type HostedCosmeticGrantRouteDeps = {
  verify: HostedCosmeticGrantVerifier;
  cosmetics: Pick<AccountCosmeticsService, "grantProduct" | "revokeProduct">;
  /** This server's player id for a sign-in uid, if the account has played here. */
  playerIdFor: (authUid: string) => Promise<string | undefined>;
  /** Every refusal and every change is logged. */
  onEvent: (event: "hosted_cosmetic_grant_rejected" | "hosted_cosmetic_grant_applied", details: Record<string, unknown>) => void;
};

export const registerHostedCosmeticGrantRoute = (app: FastifyInstance, deps: HostedCosmeticGrantRouteDeps): void => {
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
