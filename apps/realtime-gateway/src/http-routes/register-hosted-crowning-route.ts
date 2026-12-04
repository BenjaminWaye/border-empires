// The hosting service reads a hosted sector's crowning here to credit an open
// sector's winner in the galaxy (hosted-crowning/). Registered only on a
// hosted sector, behind the sector's admin token, since it names accounts.
import type { FastifyInstance } from "fastify";
import type { HostedGalaxyCrowning } from "@border-empires/shared";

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
      if (!crowning) return reply.code(404).send({ ok: false, error: "not_crowned" });
      return { ok: true, crowning };
    } catch (error) {
      return reply.code(503).send({ ok: false, error: error instanceof Error ? error.message : "crowning unavailable" });
    }
  });
};
