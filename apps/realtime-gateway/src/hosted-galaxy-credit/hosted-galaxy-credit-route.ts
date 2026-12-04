// POST /galaxy/hosted-crownings: the hosting service credits an open hosted
// sector's crowning to this server's galaxy (docs/sector-map-plan.md §8).
//
// The body is a crowning signed with the hosting service's ticket key, which
// this server knows only by its public half: nobody else can credit a Planet.
// The hosting service signs each try anew, valid for ten minutes; this route
// also refuses any token issued more than an hour ago, whatever its expiry
// says (MAX_AGE_SECONDS). A sector is credited once, so a replayed request
// changes nothing.
import { HOSTED_GALAXY_CREDIT_AUDIENCE, HOSTED_SECTOR_TICKET_ALGORITHM, HOSTED_SECTOR_TICKET_ISSUER, parseHostedGalaxyCrowning, type HostedGalaxyCrowning } from "@border-empires/shared";
import type { FastifyInstance } from "fastify";
import { importSPKI, jwtVerify } from "jose";

import { hostedGalaxyCreditCounters } from "./hosted-galaxy-credit-counters.js";
import type { HostedGalaxyCrowningStore } from "./hosted-galaxy-crowning-store.js";

const MAX_AGE_SECONDS = 3_600;
const CLOCK_TOLERANCE_SECONDS = 30;

export type HostedGalaxyCreditRejectReason = "bad_signature" | "bad_crowning";

/** Call at boot: an unreadable key would refuse every credit while the server looks healthy. */
export const assertHostedGalaxyCreditKey = async (publicKeyBase64: string | undefined): Promise<void> => {
  if (!publicKeyBase64) return;
  try {
    await importSPKI(`-----BEGIN PUBLIC KEY-----\n${publicKeyBase64.replace(/\s+/g, "")}\n-----END PUBLIC KEY-----`, HOSTED_SECTOR_TICKET_ALGORITHM);
  } catch {
    throw new Error("HOSTED_GALAXY_CREDIT_PUBLIC_KEY is not a readable Ed25519 public key (base64 of the SPKI DER, without PEM header lines)");
  }
};

/** Reads a signed credit. The key is base64 of the SPKI DER, like HOSTED_SECTOR_TICKET_PUBLIC_KEY. */
export const createHostedGalaxyCreditVerifier = (publicKeyBase64: string, options: { now?: () => number } = {}) => {
  const key = importSPKI(`-----BEGIN PUBLIC KEY-----\n${publicKeyBase64.replace(/\s+/g, "")}\n-----END PUBLIC KEY-----`, HOSTED_SECTOR_TICKET_ALGORITHM);
  key.catch(() => undefined);
  return async (credit: unknown): Promise<{ ok: true; crowning: HostedGalaxyCrowning } | { ok: false; reason: HostedGalaxyCreditRejectReason }> => {
    if (typeof credit !== "string" || credit.length > 64_000) return { ok: false, reason: "bad_signature" };
    let payload: Record<string, unknown>;
    try {
      ({ payload } = await jwtVerify(credit, await key, {
        algorithms: [HOSTED_SECTOR_TICKET_ALGORITHM],
        issuer: HOSTED_SECTOR_TICKET_ISSUER,
        audience: HOSTED_GALAXY_CREDIT_AUDIENCE,
        requiredClaims: ["exp", "iat"],
        maxTokenAge: MAX_AGE_SECONDS,
        clockTolerance: CLOCK_TOLERANCE_SECONDS,
        ...(options.now ? { currentDate: new Date(options.now()) } : {})
      }));
    } catch {
      return { ok: false, reason: "bad_signature" };
    }
    const crowning = parseHostedGalaxyCrowning(payload.crowning);
    return crowning ? { ok: true, crowning } : { ok: false, reason: "bad_crowning" };
  };
};

export type HostedGalaxyCreditRouteDeps = {
  verify: ReturnType<typeof createHostedGalaxyCreditVerifier>;
  store: HostedGalaxyCrowningStore;
  /** The last public contest that has ended: its sequence, or the one before the running contest. */
  lastEndedSeasonSequence: () => Promise<number>;
  now?: () => number;
  /** Every refusal and every credit is logged (a guard that never shows is a guard nobody can check). */
  onEvent: (
    event: "hosted_galaxy_credit_rejected" | "hosted_galaxy_credit_recorded" | "hosted_galaxy_credit_duplicate" | "hosted_galaxy_credit_stored_unreadable",
    details: Record<string, unknown>
  ) => void;
};

export const registerHostedGalaxyCreditRoute = (app: FastifyInstance, deps: HostedGalaxyCreditRouteDeps): void => {
  app.post("/galaxy/hosted-crownings", async (request, reply) => {
    const verified = await deps.verify((request.body as { credit?: unknown } | undefined)?.credit);
    if (!verified.ok) {
      deps.onEvent("hosted_galaxy_credit_rejected", { reason: verified.reason });
      return reply.code(verified.reason === "bad_signature" ? 401 : 400).send({ ok: false, error: verified.reason });
    }
    const recorded = await deps.store.record({
      crowning: verified.crowning,
      afterSeasonSequence: await deps.lastEndedSeasonSequence(),
      receivedAt: (deps.now ?? Date.now)()
    });
    const { sectorId } = verified.crowning;
    // A repeat is fine only if the first credit still counts. A stored row that
    // no longer parses is left out of the galaxy (the store skips it), so the
    // hosting service is told, keeps trying and alerts, instead of marking it done.
    if (!recorded && !(await deps.store.list()).some((entry) => entry.crowning.sectorId === sectorId)) {
      hostedGalaxyCreditCounters.increment("stored_unreadable");
      deps.onEvent("hosted_galaxy_credit_stored_unreadable", { sectorId });
      return reply.code(500).send({ ok: false, error: "stored_crowning_unreadable" });
    }
    deps.onEvent(recorded ? "hosted_galaxy_credit_recorded" : "hosted_galaxy_credit_duplicate", { sectorId });
    return { ok: true, recorded };
  });
};
