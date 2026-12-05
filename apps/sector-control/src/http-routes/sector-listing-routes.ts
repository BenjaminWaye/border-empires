// Public listing of open hosted sectors for the Sector Map. No sign-in: open
// sectors are listed for every player, guests on the web included (owner
// decision 2026-11-30), and board data is public under hosted-sectors-plan Q9.
// Private sectors never appear here; members get theirs from /hosting/sectors.
import type { FastifyInstance } from "fastify";

import { parseSectorListingQuery } from "../sector-boards/sector-listing.js";
import type { SectorListingService } from "../sector-boards/sector-listing-service.js";
import type { GalaxyStarsView } from "../galaxy-stars/galaxy-star-claim.js";

const ID_PATTERN = /^[a-z0-9-]{1,64}$/;
/** The list changes once a pass (a minute); browsers and Caddy may reuse an answer for a while within it. */
const CACHE_CONTROL = "public, max-age=15";

/** `galaxy`: the galaxy's stars, read live so a star taken a moment ago is not offered as free. */
export const registerSectorListingRoutes = (app: FastifyInstance, listing: SectorListingService, galaxy: () => GalaxyStarsView): void => {
  // Every star and which ones are taken, by any sector (open or private): the Sector Map draws the rest
  // as unclaimed stars a House can pay to open. Indexes only, nothing about who holds them.
  app.get("/hosting/galaxy", async (_request, reply) => {
    void reply.header("cache-control", "public, max-age=5");
    return { ok: true, ...galaxy() };
  });

  app.get("/hosting/listing", async (request, reply) => {
    const query = parseSectorListingQuery((request.query ?? {}) as Record<string, unknown>);
    if (!query) return reply.code(400).send({ ok: false, code: "BAD_QUERY", message: "Not a valid listing query." });
    void reply.header("cache-control", CACHE_CONTROL);
    return { ok: true, ...listing.page(query) };
  });

  app.get("/hosting/listing/:sectorId", async (request, reply) => {
    const sectorId = (request.params as Record<string, unknown>).sectorId;
    const sector = typeof sectorId === "string" && ID_PATTERN.test(sectorId) ? listing.one(sectorId) : undefined;
    if (!sector) return reply.code(404).send({ ok: false, code: "NOT_FOUND", message: "No such open sector." });
    void reply.header("cache-control", CACHE_CONTROL);
    return { ok: true, sector };
  });
};
