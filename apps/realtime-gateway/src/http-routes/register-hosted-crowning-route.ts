// The hosting service reads a hosted sector's crowning here to credit an open
// sector's winner in the galaxy (hosted-crowning/). Registered only on a
// hosted sector, behind the sector's admin token, since it names accounts.
//
// Before the crowning it answers 404 with `error: "not_crowned"`. The hosting
// service waits on that body only: a bare 404 (a server whose build predates
// this route) is a failure it alerts on, never "not crowned yet" for ever.
import type { FastifyInstance } from "fastify";
import { HOSTED_CROWNING_NOT_CROWNED, type HostedGalaxyCrowning } from "@border-empires/shared";

export type HostedCrowningRouteDeps = {
  adminAuthorized: (authorization: string | undefined) => boolean;
  readCrowning: () => Promise<HostedGalaxyCrowning | undefined>;
};

export const registerHostedCrowningRoute = (app: FastifyInstance, deps: HostedCrowningRouteDeps): void => {
  app.get("/admin/hosted/crowning", async (request, reply) => {
    const authorization = typeof request.headers.authorization === "string" ? request.headers.authorization : undefined;
    if (!deps.adminAuthorized(authorization)) return reply.code(401).send({ ok: false, error: "unauthorized" });
    try {
      const crowning = await deps.readCrowning();
      if (!crowning) return reply.code(404).send({ ok: false, error: HOSTED_CROWNING_NOT_CROWNED });
      return { ok: true, crowning };
    } catch (error) {
      return reply.code(503).send({ ok: false, error: error instanceof Error ? error.message : "crowning unavailable" });
    }
  });
};
