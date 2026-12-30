import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
  ANCILLARY_FACTORY_STANDALONE_REGEN_PER_MINUTE,
  INCUBATION_ENGINE_INSTANT_POPULATION_BURST,
  NETWORK_RESOURCES,
  NEURAL_WORKS_NETWORK_MANPOWER_REGEN_PER_ANCILLARY_FACTORY,
  RESOURCE_NETWORKS,
  ancillaryFactoryCapacityBonus,
  manpowerPerBatch,
  networkBuildAction
} from "@border-empires/shared";
import { MONUMENT_COMPONENT_BUILD_DEFS } from "../client-tile-action-monument-parts/client-tile-action-monument-parts.js";
import { fileURLToPath } from "node:url";

import { buildDetailTextForAction } from "./client-tile-action-detail-text.js";
import type { Tile } from "../client-types.js";

const baseTile: Tile = {
  x: 10,
  y: 10,
  terrain: "LAND",
  ownerId: "me",
  ownershipState: "SETTLED"
};

describe("buildDetailTextForAction — build_observatory", () => {
  it("states what it casts, what it blocks and its vision", () => {
    const text = buildDetailTextForAction("build_observatory", baseTile);
    expect(text).toMatch(/blocks hostile ones within \d+ tiles/);
    expect(text).toContain("Casts Aether abilities");
    // The count depends on upgrades (Resonance Governor doubles it), so the text names none.
    expect(text).not.toMatch(/\d shots/);
  });
});

describe("buildDetailTextForAction — build_manufactory", () => {
  it("describes the flat income, production bonus, and completion reward", () => {
    const text = buildDetailTextForAction("build_manufactory", baseTile);
    expect(text).toContain("+4 coin/day");
    expect(text).toContain("+10% base town coin");
    expect(text).toContain("+40 coin at once");
  });
});

describe("buildDetailTextForAction — build_hydrogarden (Hydrogarden)", () => {
  it("says it adds +2 FOOD slots on grain resource tiles", () => {
    const text = buildDetailTextForAction("build_hydrogarden", { ...baseTile, resource: "FARM" });
    expect(text).toBe("+2 FOOD slots.");
  });

  it("says it does not boost fish tiles", () => {
    expect(buildDetailTextForAction("build_hydrogarden", { ...baseTile, resource: "FISH" })).toBe("No effect on fish.");
  });
});

describe("manpower building detail", () => {
  it("shows Neural Works output per batch", () => {
    expect(buildDetailTextForAction("build_neural_works", baseTile)).toContain("+24 manpower per batch");
  });
});

describe("buildDetailTextForAction — manpower structures", () => {
  it("describes the Ancillary Factory with its regen numbers from shared constants", () => {
    const text = buildDetailTextForAction("build_ancillary_factory", baseTile);
    expect(text).toContain(`+${manpowerPerBatch(ANCILLARY_FACTORY_STANDALONE_REGEN_PER_MINUTE)} manpower per batch`);
    expect(text).toContain(`+${manpowerPerBatch(NEURAL_WORKS_NETWORK_MANPOWER_REGEN_PER_ANCILLARY_FACTORY)} more with a linked Neural Works`);
  });

  it("describes the Reserve Lattice and Ancillary Depot with the capacity shares the server pays", () => {
    // ancillaryFactoryCapacityBonus: 600 + base × (0.35 with a Lattice, else 0.10) per depot.
    // The server zeroes the old +300-per-depot argument whenever a depot is active.
    const lattice = buildDetailTextForAction("build_reserve_lattice", baseTile);
    const depot = buildDetailTextForAction("build_ancillary_depot", baseTile);
    expect(ancillaryFactoryCapacityBonus(1000, 1, false)).toBe(700);
    expect(ancillaryFactoryCapacityBonus(1000, 1, true)).toBe(950);
    expect(lattice).toContain("35%");
    expect(lattice).toContain("instead of 10%");
    expect(depot).toContain("+600 manpower cap, plus 10%");
    expect(depot).toContain("35% with a linked Reserve Lattice");
    expect(`${lattice} ${depot}`).not.toContain("300");
  });

  it("has detail copy for every action the client asks it to describe", () => {
    // Build rows concatenate this text with a suffix, so a missing entry renders
    // the literal word "undefined" (or, behind `?? ""`, an empty description).
    const srcRoot = fileURLToPath(new URL("../", import.meta.url));
    const ids = new Set<string>(NETWORK_RESOURCES.map((resource) => networkBuildAction(resource)));
    ids.add("build_hydrogarden");
    for (const def of MONUMENT_COMPONENT_BUILD_DEFS) ids.add(def.actionId);
    const walk = (dir: string): void => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const path = join(dir, entry.name);
        if (entry.isDirectory()) walk(path);
        else if (entry.name.endsWith(".ts") && !entry.name.endsWith(".test.ts")) {
          for (const match of readFileSync(path, "utf8").matchAll(/buildDetailTextForAction\(\s*"([a-z0-9_]+)"/g)) ids.add(match[1]!);
        }
      }
    };
    walk(srcRoot);
    expect(ids.size).toBeGreaterThan(40); // sanity: the scan found the call sites
    // remove_structure only has copy when the tile has a structure on it.
    const missing = [...ids].filter((id) => id !== "remove_structure" && !buildDetailTextForAction(id, baseTile, baseTile));
    expect(missing).toEqual([]);
  });

  it("describes resource-network buildings from their deposit", () => {
    expect(buildDetailTextForAction(networkBuildAction("LUXURY_BIOTA"), baseTile)).toBe("+2 biota slots.");
    expect(buildDetailTextForAction(networkBuildAction("PRECURSOR_SALVAGE"), baseTile)).toBe(RESOURCE_NETWORKS.PRECURSOR_SALVAGE.effect);
  });
});

describe("Hydroworks detail text", () => {
  // Regression: the row said "Build on this support tile for supported town",
  // but Hydroworks builds on any owned land tile, frontier tiles included.
  it.each([
    ["garrisoned", baseTile],
    ["frontier", { ...baseTile, ownershipState: "FRONTIER" } as Tile]
  ])("does not claim a support tile is needed on a %s tile", (_label, tile) => {
    const detail = buildDetailTextForAction("build_hydroworks", tile) ?? "";
    expect(detail).not.toMatch(/this support tile|supported town|settled tile/);
  });
});

describe("buildDetailTextForAction — build_incubation_engine", () => {
  it("states the 50,000 population burst from the shared constant, not a stale hardcoded number", () => {
    const text = buildDetailTextForAction("build_incubation_engine", baseTile);
    expect(INCUBATION_ENGINE_INSTANT_POPULATION_BURST).toBe(50_000);
    expect(text).toContain(`+${INCUBATION_ENGINE_INSTANT_POPULATION_BURST.toLocaleString("en-US")} people at once`);
    expect(text).not.toContain("+10,000");
  });
});

// Owner, 2026-12-29: "People don't play games to read text about how the game works." One short line per building.
it("keeps every build description short", () => {
  const ids = [...NETWORK_RESOURCES.map((resource) => networkBuildAction(resource)), ...MONUMENT_COMPONENT_BUILD_DEFS.map((def) => def.actionId),
    "build_observatory", "build_siege_camp", "build_fortification", "build_manufactory", "build_ancillary_depot", "build_ancillary_factory", "build_neural_works", "build_census_hall", "build_hydroworks", "build_relay_beacon"];
  const long = ids.map((id) => buildDetailTextForAction(id, baseTile) ?? "").filter((text) => text.length > 130);
  expect(long).toEqual([]);
});
