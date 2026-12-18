// Dumps the structure catalogue (names, costs, where each may be built, what
// unlocks it) from packages/shared into data/structures.json for the Godot
// client. The web client imports these tables directly; INIT does not carry them.
//
// Run from the repo root:
//   apps/realtime-gateway/node_modules/.bin/tsx apps/godot-client/tools/export-catalog.mts
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { STRUCTURE_REGISTRY } from "../../../packages/shared/src/structure-registry-index.js";
import { STRUCTURE_DISPLAY_NAMES } from "../../../packages/shared/src/structure-display-names/structure-display-names.js";
import { FORT_TIER_LADDER, SIEGE_TIER_LADDER, structureCostDefinition } from "../../../packages/shared/src/structure-costs/structure-costs.js";
import { structurePlacementMetadata } from "../../../packages/shared/src/structure-placement.js";

const out: Record<string, unknown> = {};
for (const [type, spec] of Object.entries(STRUCTURE_REGISTRY)) {
  let cost: unknown;
  try {
    cost = structureCostDefinition(type as never);
  } catch {
    cost = undefined;
  }
  out[type] = {
    name: (STRUCTURE_DISPLAY_NAMES as Record<string, string>)[type] ?? type,
    spec: JSON.parse(JSON.stringify(spec)),
    cost: cost ? JSON.parse(JSON.stringify(cost)) : null,
    placement: structurePlacementMetadata(type as never) ?? null
  };
}
const file = join(dirname(fileURLToPath(import.meta.url)), "..", "data", "structures.json");
writeFileSync(file, JSON.stringify({ structures: out, fortTiers: FORT_TIER_LADDER, siegeTiers: SIEGE_TIER_LADDER }, null, 1));
console.log(`structures: ${Object.keys(out).length}`);
