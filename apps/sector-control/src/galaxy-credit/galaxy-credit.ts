// Galaxy credit for open hosted sectors (docs/sector-map-plan.md §8; owner
// decision 2026-11-30): an open sector's winner holds a Planet in the main
// galaxy and its other Houses their Outposts and Stipends; a private sector
// earns none. After each reconciler pass this reads the crowning of every
// open sector that has ended from its server, signs it with the ticket key,
// and posts it to the main gateway, until the gateway has it. The server is
// kept for days after the contest ends (the look-around), and past it while
// the credit is outstanding (GALAXY_CREDIT_GRACE_MS, hosting-reconciler.ts),
// so a gateway outage only delays the credit; the owner is told when one
// starts failing, and again if it is given up.
import { HOSTED_GALAXY_CREDIT_AUDIENCE, HOSTED_SECTOR_TICKET_ALGORITHM, HOSTED_SECTOR_TICKET_ISSUER, parseHostedGalaxyCrowning, type HostedGalaxyCrowning } from "@border-empires/shared";
import { importPKCS8, SignJWT } from "jose";

import type { HostingStore, SectorRecord } from "../hosting-store/hosting-store.js";
import { CrowningRouteMissingError, type HostingAlert, type ServerProvider } from "../providers/providers.js";
import type { GalaxyCreditLog } from "./galaxy-credit-log.js";

/** Ten minutes: the gateway accepts a signed credit for at most an hour, and a new one is signed on every try. */
const CREDIT_TTL_SECONDS = 600;

export type GalaxyCreditPost = (url: string, body: { credit: string }) => Promise<{ status: number; body: unknown }>;

export const createGalaxyCreditSigner = (privateKeyPem: string, now: () => number) => {
  const key = importPKCS8(privateKeyPem, HOSTED_SECTOR_TICKET_ALGORITHM);
  key.catch(() => undefined);
  return async (crowning: HostedGalaxyCrowning): Promise<string> => {
    const issuedAt = Math.floor(now() / 1000);
    return new SignJWT({ crowning })
      .setProtectedHeader({ alg: HOSTED_SECTOR_TICKET_ALGORITHM })
      .setIssuer(HOSTED_SECTOR_TICKET_ISSUER)
      .setAudience(HOSTED_GALAXY_CREDIT_AUDIENCE)
      .setIssuedAt(issuedAt)
      .setExpirationTime(issuedAt + CREDIT_TTL_SECONDS)
      .sign(await key);
  };
};

const postJson: GalaxyCreditPost = async (url, body) => {
  const response = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(10_000), redirect: "error" });
  return { status: response.status, body: await response.json().catch(() => undefined) };
};

export const createGalaxyCreditor = (deps: {
  store: Pick<HostingStore, "listSectorsInStates">;
  servers: Pick<ServerProvider, "getCrowning">;
  log: GalaxyCreditLog;
  /** The main gateway's POST /galaxy/hosted-crownings. */
  url: string;
  sign: (crowning: HostedGalaxyCrowning) => Promise<string>;
  alert: HostingAlert;
  now: () => number;
  post?: GalaxyCreditPost;
}) => {
  const post = deps.post ?? postJson;

  const creditOne = async (sectorId: string, hostname: string): Promise<"credited" | "not_crowned"> => {
    const raw = await deps.servers.getCrowning(hostname);
    if (raw === undefined) return "not_crowned";
    const crowning = parseHostedGalaxyCrowning(raw);
    if (!crowning) throw new Error("the sector's crowning is not well formed");
    // A server answers only for itself; anything else is refused rather than credited to the wrong sector.
    if (crowning.sectorId !== sectorId) throw new Error(`the crowning names sector ${crowning.sectorId}`);
    const reply = await post(deps.url, { credit: await deps.sign(crowning) });
    if (reply.status !== 200 || (reply.body as { ok?: unknown } | undefined)?.ok !== true) throw new Error(`the main gateway answered ${reply.status}`);
    return "credited";
  };

  return {
    /** Every open sector that has ended and is not yet credited. A private sector is never sent. */
    async runOnce(): Promise<void> {
      // A crowned sector refunded afterwards keeps its credit (no revocation), so it is sent while its server stands.
      for (const sector of deps.store.listSectorsInStates(["ended", "refunded"])) {
        if (!awaitsCredit(deps.log, sector) || !sector.hostname || (sector.state === "refunded" && !sector.serverRef)) continue;
        const now = deps.now();
        try {
          if ((await creditOne(sector.sectorId, sector.hostname)) === "credited") deps.log.markCredited(sector.sectorId, now);
        } catch (error) {
          if (error instanceof CrowningRouteMissingError) {
            // It can never answer: stop waiting, so the server is not kept days for nothing (hosting-reconciler.ts).
            deps.log.giveUp(sector.sectorId, now);
            deps.alert("galaxy_credit_abandoned", { sectorId: sector.sectorId, error: error.message });
            continue;
          }
          if (deps.log.noteFailure(sector.sectorId, now)) {
            deps.alert("galaxy_credit_failed", { sectorId: sector.sectorId, error: error instanceof Error ? error.message : String(error) });
          }
        }
      }
    }
  };
};

export type GalaxyCreditor = ReturnType<typeof createGalaxyCreditor>;

/** An open sector that ended with a crowning the galaxy does not have yet, and that has not been given up. */
const awaitsCredit = (log: Pick<GalaxyCreditLog, "isCredited" | "isGivenUp">, sector: Pick<SectorRecord, "sectorId" | "visibility" | "endedAt">): boolean =>
  sector.visibility === "open" && sector.endedAt !== undefined && !log.isCredited(sector.sectorId) && !log.isGivenUp(sector.sectorId);

/** For the reconciler: a sector whose credit is outstanding keeps its server (hosting-reconciler.ts). */
export const galaxyCreditOutstanding = (log: Pick<GalaxyCreditLog, "isCredited" | "isGivenUp">) =>
  (sector: Pick<SectorRecord, "sectorId" | "visibility" | "endedAt">): boolean => awaitsCredit(log, sector);
