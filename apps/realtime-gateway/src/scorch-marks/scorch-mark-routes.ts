import type { FastifyInstance } from "fastify";
import type { ScorchMarkStore } from "./scorch-mark-store.js";

// Public/unauthenticated, like the Sovereign Siege Engine strike history:
// every mark here was already broadcast live to every connected player. It
// only lets a player who connects later catch up on still-burning ground.
export const registerScorchMarkRoutes = (app: FastifyInstance, deps: { scorchMarkStore?: ScorchMarkStore }): void => {
  app.get("/world-events/scorch-marks", async (_request, reply) => {
    if (!deps.scorchMarkStore) {
      reply.code(503);
      return { ok: false, error: "world events are unavailable" };
    }
    return { ok: true, marks: await deps.scorchMarkStore.listLive() };
  });
};
