// Dumps the build list's fixed tables into data/build_catalog.json for the
// Godot client (scripts/build_catalog*.gd): every build row's label, detail
// copy, cost-line effect text, required technology, category and art; each
// structure's placement, price, build time, slots and upkeep; the fort and
// siege tier ladders. The rules that pick rows and grey them for a given tile
// and player live in build_catalog_rules.gd, ported from
// client-tile-action-logic.ts; INIT carries none of these tables.
//
// The client modules are evaluated in the running web client (vite), so the
// copy is exactly what the live build list shows. Needs the client dev server:
//   node apps/godot-client/tools/export-build-catalog.mjs [http://localhost:5173]
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const repo = join(here, "..", "..", "..");
const pnpm = join(repo, "node_modules", ".pnpm");
const playwright = readdirSync(pnpm).find((name) => name.startsWith("playwright-core@"));
const { chromium } = await import(join(pnpm, playwright, "node_modules", "playwright-core", "index.mjs"));
const base = process.argv[2] ?? "http://localhost:5173";
// Every build_* action id the tile menu can offer (client-build-action-dispatch.ts cases).
const dispatch = readFileSync(join(repo, "packages", "client", "src", "client-tile-action-support", "client-build-action-dispatch.ts"), "utf8");
const actionIds = [...new Set([...dispatch.matchAll(/case "(build_[a-z0-9_]+)":/g)].map((match) => match[1]))];
const sharedIndex = join(repo, "packages", "shared", "src", "index.ts");
const domainIndex = join(repo, "packages", "game-domain", "src", "index.ts");

const browser = await chromium.launch({ channel: "chrome", headless: true, args: ["--mute-audio"] });
let tables;
try {
  const page = await browser.newPage();
  await page.goto(base + "/?devPlayerId=ai-3");
  await page.waitForTimeout(4000);
  tables = await page.evaluate(async ({ actionIds, sharedIndex, domainIndex }) => {
    const load = (path) => import(/* @vite-ignore */ "/src/" + path);
    const S = await import(/* @vite-ignore */ "/@fs" + sharedIndex);
    const D = await import(/* @vite-ignore */ "/@fs" + domainIndex);
    const dispatch = await load("client-tile-action-support/client-build-action-dispatch.ts");
    const category = await load("client-tile-menu-building-category/client-tile-menu-building-category.ts");
    const detail = await load("client-tile-action-detail-text/client-tile-action-detail-text.ts");
    const icons = await load("client-build-menu-icons/client-build-menu-icons.ts");
    const crops = await load("client-build-menu-icons/client-build-menu-art-crop.ts");
    const display = await load("client-map-display.ts");
    const upkeep = await load("client-structure-upkeep-text/client-structure-upkeep-text.ts");
    const parts = await load("client-tile-action-monument-parts/client-tile-action-monument-parts.ts");
    const perimeter = await load("client-fort-perimeter/client-fort-perimeter.ts");
    const consts = await load("client-constants.ts");
    const art = (id) => {
      const url = icons.buildActionArtUrl(id);
      return url ? { url: url.split("?")[0], crop: crops.BUILD_MENU_ART_CROP[url] ?? null } : null;
    };
    // A stand-in town; the Godot side puts the real name (or "town at (x, y)") where TOWN sits.
    const TOWN = "\u0001TOWN\u0001";
    const plain = { x: 0, y: 0, terrain: "LAND" };
    const town = { x: 0, y: 0, town: { name: TOWN } };
    const actions = {};
    const refineries = await load("client-refineries/refinery-action-ids.ts");
    const all = [...actionIds, ...S.NETWORK_RESOURCES.map(S.networkBuildAction), ...Object.keys(refineries.REFINERY_BUILD_ACTION_TYPES)];
    for (const id of all) {
      const structure = dispatch.structureTypeForTileAction(id) ?? null;
      actions[id] = {
        structure,
        tech: dispatch.requiredTechForTileAction(id) ?? null,
        category: structure ? category.structureBuildingCategory(structure) : "infrastructure",
        sortRank: structure ? S.structureSortRank(structure) : 99,
        detail: detail.buildDetailTextForAction(id, plain, town) ?? "",
        art: art(id)
      };
    }
    actions.build_afc = { structure: null, tech: null, category: "infrastructure", sortRank: 99, detail: "", art: art("build_afc") };
    // Copy that names what already stands on the tile.
    const variants = {
      build_fortification: Object.fromEntries(S.FORT_TIER_ORDER.map((v) => [v, detail.buildDetailTextForAction("build_fortification", { ...plain, fort: { variant: v } })])),
      build_siege_camp: Object.fromEntries(S.SIEGE_TIER_ORDER.map((v) => [v, detail.buildDetailTextForAction("build_siege_camp", { ...plain, siegeBattery: { variant: v } })])),
      build_siege_camp_beacon: detail.buildDetailTextForAction("build_siege_camp", { ...plain, economicStructure: { type: "RELAY_BEACON" } }),
      build_manufactory_clearing: detail.buildDetailTextForAction("build_manufactory", plain, { x: 0, y: 0, town: { name: TOWN, clearingHouseActive: true } })
    };
    const structures = {};
    const types = Object.keys(S.STRUCTURE_REGISTRY ?? {});
    for (const type of types) {
      let placement = null;
      try { placement = S.structurePlacementMetadata(type); } catch { placement = null; }
      let cost = null;
      try { cost = S.structureCostDefinition(type); } catch { cost = null; }
      let slots = [];
      try { slots = S.SYNTHESIZER_STRUCTURE_TYPES.includes(type) ? [] : S.structureSlotRequirements(type); } catch { slots = []; }
      let upkeepBits = [];
      try { upkeepBits = upkeep.upkeepDescriptorFor(type); } catch { upkeepBits = []; }
      let buildMs = 0;
      try { buildMs = S.structureBuildDurationMs(type); } catch { buildMs = 0; }
      structures[type] = {
        name: display.STRUCTURE_DISPLAY_NAMES?.[type] ?? (S.structureDisplayName ? S.structureDisplayName(type) : type),
        kind: S.STRUCTURE_REGISTRY[type]?.kind ?? null,
        showOn: placement?.showOn ?? [],
        resourceTypes: placement?.resourceTypes ?? null,
        excludesResourceTiles: Boolean(placement?.excludesResourceTiles),
        requiresTownOrSupport: placement ? S.structureRequiresTownOrSupportTile(type) : false,
        category: placement ? category.structureBuildingCategory(type) : null,
        sortRank: placement ? S.structureSortRank(type) : 99,
        gold: cost ? { base: cost.baseGoldCost, scaling: cost.scaling ?? null } : null,
        manpower: cost?.manpowerCost ?? 0,
        buildMs,
        speedKey: S.structureBuildSpeedEffectKey(type) ?? null,
        manpowerKey: S.structureManpowerCostEffectKey(type) ?? null,
        slots,
        upkeep: upkeepBits
      };
    }
    const fortTiers = {};
    for (const v of S.FORT_TIER_ORDER) {
      const ring = perimeter.fortPerimeterSummary(v);
      fortTiers[v] = { ...S.FORT_TIER_LADDER[v], label: S.FORT_VARIANT_LABELS[v], tech: S.fortTierTechId(v) ?? null, stat: `Defense ×${S.FORT_TIER_LADDER[v].defenseMult.toFixed(2)} · perimeter ×${ring.mult}, ${ring.reach}`, buildMs: S.fortBuildDurationMs(v) };
    }
    const siegeTiers = {};
    for (const v of S.SIEGE_TIER_ORDER) {
      siegeTiers[v] = { ...S.SIEGE_TIER_LADDER[v], label: S.SIEGE_VARIANT_LABELS[v], tech: S.siegeTierTechId(v) ?? null, stat: `Attack ×${S.SIEGE_TIER_LADDER[v].attackMult.toFixed(2)}`, buildMs: S.siegeBatteryBuildDurationMs(v) };
    }
    const networks = {};
    for (const resource of S.NETWORK_RESOURCES) {
      const n = S.RESOURCE_NETWORKS[resource];
      networks[resource] = { building: n.building, buildingName: n.buildingName, tech: n.tech, effect: n.effect, action: S.networkBuildAction(resource) };
    }
    const pct = (mult) => Math.round((mult - 1) * 100);
    const batch = (perMinute) => S.manpowerPerBatch(perMinute);
    // The cost line's effect text after "cost • time • " (client-tile-action-logic.ts and its row modules).
    const effects = {
      OBSERVATORY: `+${consts.OBSERVATORY_VISION_BONUS} vision`,
      SKY_DOCK: `${consts.SKY_DOCK_BOMBARD_RADIUS}-tile bombard range • 200 crystal + 5k coin/shot • 20m cooldown`,
      AMBARIC_TRANSFORMER: "powers nearby late structures",
      RESONANCE_GRID: "blocks bombardment within 30 tiles",
      MINISTRY_HALL: "reduces local town FOOD-slot demand",
      HYDROWORKS: `every Hydrogarden within 10 tiles gains +${S.HYDROWORKS_HYDROGARDEN_FOOD_SLOT_BONUS} FOOD slots`,
      TITANIUM_WEAPONS_FACTORY: "Arsenal District concentration amplifies all factories assigned to this town • +1.5% attack / +3% defense per copy",
      UMBRITE_WEAPONS_FACTORY: "Arsenal District concentration amplifies all factories assigned to this town • +3% attack / +1.5% defense per copy",
      MANUFACTORY: `+${pct(D.manufactoryGoldProductionMultiplier(1, false))}% town coin production (stacks)`,
      MANUFACTORY_CLEARING: `+${pct(D.manufactoryGoldProductionMultiplier(1, true))}% town coin production (stacks)`,
      INCUBATION_ENGINE: `+${S.INCUBATION_ENGINE_INSTANT_POPULATION_BURST.toLocaleString("en-US")} population burst on completion (one-time)`,
      CENSUS_HALL: "+40,000 population per connected Incubation Engine • −50% town upgrade cost",
      CLEARING_HOUSE: `connected Manufactory coin bonus: +${pct(D.manufactoryGoldProductionMultiplier(1, false))}% → +${pct(D.manufactoryGoldProductionMultiplier(1, true))}% per copy`,
      TRADE_NEXUS: "+50/40/30% town coin for the first 3 connected towns",
      NEURAL_WORKS: `amplifies every Ancillary Factory in this connected-town network (+${batch(S.NEURAL_WORKS_NETWORK_MANPOWER_REGEN_PER_ANCILLARY_FACTORY)} manpower per batch each) • boosts outpost muster within 50 tiles • one per connected-town network`,
      RESERVE_LATTICE: `changes connected Ancillary Depots to +${S.ANCILLARY_DEPOT_MANPOWER_CAP_BONUS} cap and +${Math.round(S.ANCILLARY_DEPOT_BASE_CAP_SHARE_LATTICE * 100)}% of local terrain-adjusted base capacity • one per connected-town network`,
      ANCILLARY_FACTORY: `+${batch(S.ANCILLARY_FACTORY_STANDALONE_REGEN_PER_MINUTE)} manpower per batch empire-wide, +${batch(S.NEURAL_WORKS_NETWORK_MANPOWER_REGEN_PER_ANCILLARY_FACTORY)} per batch if a Neural Works is in this town's connected network`,
      HARBOR_EXCHANGE: "+1440 coin/day per connected dock",
      ANCILLARY_DEPOT: `+${S.ANCILLARY_DEPOT_MANPOWER_CAP_BONUS} manpower cap plus +10% of this town's terrain-adjusted base capacity • +${Math.round(S.ANCILLARY_DEPOT_BASE_CAP_SHARE_LATTICE * 100)}% instead when covered by a Reserve Lattice network`,
      VIVARIUM: `covers ${S.VIVARIUM_BIOTA_SLOTS} of this town's sedative biota ${S.VIVARIUM_BIOTA_SLOTS === 1 ? "slot" : "slots"}, so it needs one less from biota sites`,
      HYDROGARDEN: `+${S.TILE_SLOT_BOOST_STRUCTURES.HYDROGARDEN} FOOD slot`,
      FARM_PLOT: `+${S.FARM_PLOT_FOOD_SLOT_SUPPLY.FARM_PLOT} FOOD ${S.FARM_PLOT_FOOD_SLOT_SUPPLY.FARM_PLOT === 1 ? "slot" : "slots"}`,
      HYDROGARDEN_PLOT: `+${S.FARM_PLOT_FOOD_SLOT_SUPPLY.HYDROGARDEN_PLOT} FOOD ${S.FARM_PLOT_FOOD_SLOT_SUPPLY.HYDROGARDEN_PLOT === 1 ? "slot" : "slots"}`,
      MONUMENT_FINAL: "build 3 parts first"
    };
    for (const network of Object.values(networks)) effects[network.building] = network.effect;
    // What a standing building gives (structureModifiersFor; the town screen's Built-here "Gives").
    const modifiers = {};
    for (const type of [...Object.keys(structures), "FORT", "OBSERVATORY", "SIEGE_BATTERY"]) {
      try {
        const list = D.structureModifiersFor(type) ?? [];
        if (list.length > 0) modifiers[type] = list.map((m) => [m.statLabel, m.valueText]);
      } catch { /* not a modifier structure */ }
    }
    return {
      modifiers,
      categoryOrder: category.BUILDING_CATEGORY_ORDER,
      categoryLabels: Object.fromEntries(Object.entries(category.BUILDING_CATEGORY_LABELS).map(([k, v]) => [k, v.replace(/­/g, "")])),
      actions, variants, structures, fortTiers, siegeTiers, networks, effects,
      monumentParts: parts.MONUMENT_COMPONENT_BUILD_DEFS,
      town: (() => {
        const tiers = ["SETTLEMENT", "TOWN", "CITY", "GREAT_CITY", "METROPOLIS"];
        const profiles = Object.keys(S.TOWN_TERRAIN_PROFILES);
        const manpower = {};
        for (const tier of tiers) for (const profile of profiles) for (const coastal of [false, true]) manpower[`${tier}|${profile}|${coastal}`] = S.terrainAdjustedTownManpower(tier, profile, coastal);
        return {
          profiles: S.TOWN_TERRAIN_PROFILES,
          coastal: S.COASTAL_TOWN_MODIFIER,
          manpower,
          foodDemand: Object.fromEntries(tiers.map((tier) => [tier, S.townFoodSlotDemandForTier(tier)])),
          perBatch: S.manpowerPerBatch(1)
        };
      })(),
      afcEffects: Object.fromEntries(S.AFC_SPECIALIZATIONS.map((upgrade) => [upgrade.id, upgrade.effects])),
      monumentComponents: parts.MONUMENT_COMPONENT_TYPES ?? [],
      constants: {
        settleCost: S.SETTLE_COST,
        relayBeaconFreeFoodSlots: S.RELAY_BEACON_FREE_FOOD_SLOT_COUNT,
        relayBeaconFirstTierCount: S.RELAY_BEACON_FIRST_TIER_COUNT,
        relayBeaconFirstTierManpower: S.relayBeaconManpowerCost(0),
        relayBeaconManpower: S.relayBeaconManpowerCost(S.RELAY_BEACON_FIRST_TIER_COUNT),
        relayBeaconBuildMs: S.RELAY_BEACON_BUILD_MS,
        structureBuildMs: S.STRUCTURE_BUILD_MS,
        afcReplacementCost: S.AFC_REPLACEMENT_COST,
        townUpgradeGold: S.TOWN_TIER_UPGRADE_GOLD_COST,
        censusHallUpgradeMult: S.CENSUS_HALL_TOWN_TIER_UPGRADE_GOLD_COST_MULT,
        townToken: TOWN
      }
    };
  }, { actionIds, sharedIndex, domainIndex });
} finally {
  await browser.close();
}

// The art each row shows, copied beside the other HUD icons (no new art).
const publicDir = join(repo, "packages", "client", "public");
const icons = join(here, "..", "icons");
for (const row of Object.values(tables.actions)) {
  if (!row.art) continue;
  const name = row.art.url.replace(/^\/(icons\/)?/, "");
  const from = join(publicDir, row.art.url);
  if (!existsSync(from)) { row.art = null; continue; }
  mkdirSync(dirname(join(icons, name)), { recursive: true });
  copyFileSync(from, join(icons, name));
  row.art.file = name;
}
writeFileSync(join(here, "..", "data", "build_catalog.json"), JSON.stringify(tables, null, 1));
console.log(`actions ${Object.keys(tables.actions).length}, structures ${Object.keys(tables.structures).length}`);
