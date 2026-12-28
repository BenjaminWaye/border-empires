// Dumps the looks a waystation can hold (docs/cosmetics.md "Found in waystations") into data/waystation_finds.json:
// id -> {slot, label, svg}. A crest's drawing comes twice, for a dark and a light House colour, with the colour left
// as FIELD; standards and ancillaries use the web shop's stills, copied to icons/looks/.
//
// Run from the repo root:
//   apps/realtime-gateway/node_modules/.bin/tsx apps/godot-client/tools/export-waystation-finds.mts
import { copyFileSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { COSMETIC_CATALOG } from "../../../packages/shared/src/cosmetics/cosmetics.js";
import { insigniaSvg } from "../../../packages/client/src/client-house-crest/client-house-crest-insignia.js";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "../../..");
const looks = join(here, "../icons/looks");
mkdirSync(looks, { recursive: true });
const DARK = "#101112";
const LIGHT = "#f1f2f3";
const drawn = (field: string, id: string): string =>
  insigniaSvg(field, id as never).replaceAll(field, "FIELD").replace('class="house-insignia-device"', 'stroke-width="2.4"').replace("<svg ", '<svg xmlns="http://www.w3.org/2000/svg" ');
const finds: Record<string, unknown> = {};
for (const entry of COSMETIC_CATALOG as readonly { id: string; slot: string; label: string; waystationDrop?: boolean }[]) {
  if (entry.waystationDrop !== true) continue;
  finds[entry.id] = { slot: entry.slot, label: entry.label, ...(entry.slot === "crest" ? { dark: drawn(DARK, entry.id), light: drawn(LIGHT, entry.id) } : {}) };
  const still = join(root, `packages/client/public/shop/look-${entry.id}.webp`);
  if (entry.slot !== "crest" && existsSync(still)) copyFileSync(still, join(looks, `${entry.id}.webp`));
}
writeFileSync(join(here, "../data/waystation_finds.json"), JSON.stringify(finds, null, 1));
console.log(Object.keys(finds).join(" "));
