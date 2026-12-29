// Dumps the tables the web Manifest and AFC screens read from client modules
// (which building or ability an effect unlocks, each one's name, art, crop box
// and "build on…" line, AFC upgrade pairings) into data/manifest.json, and
// copies the art those tables name into icons/. INIT does not carry them.
//
// The modules are evaluated in the running web client, so the output is what
// the live screens use. Needs the client dev server (packages/client):
//   node apps/godot-client/tools/export-manifest.mjs [http://localhost:5173]
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const repo = join(here, "..", "..", "..");
const pnpm = join(repo, "node_modules", ".pnpm");
const playwright = readdirSync(pnpm).find((name) => name.startsWith("playwright-core@"));
const { chromium } = await import(join(pnpm, playwright, "node_modules", "playwright-core", "index.mjs"));
const base = process.argv[2] ?? "http://localhost:5173";
const source = (path) => readFileSync(join(repo, "packages", "client", "src", path), "utf8");
const effectKeys = [...new Set([
  ...source("client-tech-detail-ui/client-tech-structure-unlocks.ts").matchAll(/case "(\w+)":/g),
  ...source("client-crystal-ability-info/client-crystal-ability-info.ts").matchAll(/effects\.(\w+) === true/g)
].map((match) => match[1]))];
const labelKeys = [...source("client-tech-html/client-effect-summary-label.ts").matchAll(/key === "(\w+)" && value === true/g)].map((match) => match[1]);
const slotsPath = join(repo, "packages", "shared", "src", "structure-slots", "structure-slots.ts");

const browser = await chromium.launch({ channel: "chrome", headless: true, args: ["--mute-audio"] });
let tables;
try {
  const page = await browser.newPage();
  await page.goto(base + "/?devPlayerId=ai-3");
  await page.waitForTimeout(4000);
  tables = await page.evaluate(async ({ keys, labelKeys, slotsPath }) => {
    const load = (path) => import(/* @vite-ignore */ "/src/" + path);
    const unlocks = await load("client-tech-detail-ui/client-tech-structure-unlocks.ts");
    const abilityInfo = await load("client-crystal-ability-info/client-crystal-ability-info.ts");
    const abilityIcons = await load("client-ability-icons/client-ability-icons.ts");
    const display = await load("client-map-display.ts");
    const art = await load("client-structure-art/client-structure-art.ts");
    const crops = await load("client-build-menu-icons/client-build-menu-art-crop.ts");
    const where = await load("client-hud-v2/client-hud-v2-manifest-where.ts");
    const pointer = await load("client-hud-v2/client-hud-v2-manufactory-pointer.ts");
    const resourceIcons = await load("client-resource-icons/client-resource-icons.ts");
    const resources = {};
    for (const key of ["TITANIUM", "CRYSTAL", "UMBRITE"]) resources[key] = { art: resourceIcons.resourceSimpleIconUrl(key) };
    const slots = await import(/* @vite-ignore */ "/@fs" + slotsPath);
    const labels = await load("client-tech-html/client-effect-summary-label.ts");
    const effectLabels = {};
    for (const key of labelKeys) effectLabels[key] = labels.effectSummaryLabel(key, true);
    const effects = {};
    const abilities = {};
    const structures = {};
    const abilityRows = {};
    for (const key of keys) {
      const types = unlocks.relatedStructureTypesForTech({ effects: { [key]: true } });
      if (types.length > 0) effects[key] = types;
      const cast = abilityInfo.relatedCrystalAbilitiesForTech({ effects: { [key]: true } });
      if (cast.length > 0) abilities[key] = cast;
      for (const type of types) {
        const url = art.buildMenuArtUrl(type);
        structures[type] = {
          name: display.STRUCTURE_DISPLAY_NAMES[type] ?? type,
          monumentPart: display.MONUMENT_COMPONENT_KEYS.has(type),
          art: url ?? null,
          crop: url ? crops.BUILD_MENU_ART_CROP[url] ?? null : null,
          gain: where.structureGainLine(type) ?? null,
          where: where.structureBuildWhere(type) ?? null,
          slots: slots.SYNTHESIZER_STRUCTURE_TYPES.includes(type) ? [] : slots.structureSlotRequirements(type)
        };
      }
      for (const ability of cast) abilityRows[ability] = { name: abilityInfo.crystalAbilityNameForKey(ability), art: abilityIcons.abilityIconUrl(ability), gain: where.abilityGainLine(ability) };
    }
    return { effects, abilities, effectLabels, structures, resources, abilityInfo: abilityRows, manufactoryPointerLabel: pointer.MANUFACTORY_POINTER_LABEL };
  }, { keys: effectKeys, labelKeys, slotsPath });
} finally {
  await browser.close();
}

const publicDir = join(repo, "packages", "client", "public");
const icons = join(here, "..", "icons");
const copy = (versioned) => {
  if (!versioned) return null;
  const url = versioned.split("?")[0];
  const name = url.replace(/^\/(icons\/)?/, "");
  const from = join(publicDir, url);
  if (!existsSync(from)) { return null; }
  mkdirSync(dirname(join(icons, name)), { recursive: true });
  copyFileSync(from, join(icons, name));
  return name;
};
for (const row of Object.values(tables.structures)) row.art = copy(row.art);
for (const row of Object.values(tables.abilityInfo)) row.art = copy(row.art);
for (const row of Object.values(tables.resources)) row.art = copy(row.art);
tables.synergies = {};
const synergySource = readFileSync(join(repo, "packages", "shared", "src", "afc-specializations", "afc-synergies.ts"), "utf8");
for (const [, upgradeId, withId, text] of synergySource.matchAll(/\{ upgradeId: "([^"]+)", withId: "([^"]+)", text: "([^"]+)" \}/g)) {
  (tables.synergies[upgradeId] ??= []).push({ withId, text });
}
writeFileSync(join(here, "..", "data", "manifest.json"), JSON.stringify(tables, null, 1));
console.log(`effects ${Object.keys(tables.effects).length}, structures ${Object.keys(tables.structures).length}, abilities ${Object.keys(tables.abilityInfo).length}`);
