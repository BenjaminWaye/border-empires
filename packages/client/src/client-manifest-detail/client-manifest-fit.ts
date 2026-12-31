// "Good pick" signals for a Manifest you haven't taken yet. Every reason is a
// signal read from your own empire's state. The badge appears when a
// concrete opportunity makes the Manifest pay off now:
//   1. Resource lead: it reveals a resource and you have a survey report for
//      it, or prospect clues for it lie within a few tiles of your land.
//   2. Food need: your Food capacity is tight and it lets you add Food right
//      now -- a Hydrogarden/Hydroworks you can build immediately (free slots,
//      manpower, a usable owned site), or Seedstock's Fish bonus.
// Being able to build an unlocked structure is not a reason on its own:
// that is true of almost every Manifest, so it would badge nearly everything.
// The opposite case ("Not useful yet") is shown when every structure it
// unlocks needs a resource you have no slots of at all.
import {
  SYNTHESIZER_TYPE_SET,
  WORLD_HEIGHT,
  WORLD_WIDTH,
  prospectSignatureResource,
  structureBuildManpowerCost,
  structureSlotRequirements,
  type BuildableStructureType,
  type ProspectSignature,
  type SlotResource
} from "@border-empires/shared";
import { STRUCTURE_DISPLAY_NAMES } from "../client-map-display.js";
import type { OccupationSurveyReport, OccupationSurveyResource } from "../client-occupation-survey.js";
import type { TechInfo, Tile } from "../client-types.js";
import { prospectClueShownAt } from "../client-prospect-clue/client-prospect-clue.js";

// Unlock effect key -> the structure a player can then build directly.
// Monuments (multi-part projects) are left out on purpose: they are never
// "build right away" material. Only FOOD_NEED_BUILDS can earn a Good pick;
// the rest still drive the "Not useful yet" note.
const BUILDABLE_UNLOCKS: Readonly<Record<string, BuildableStructureType>> = {
  unlockForts: "FORT",
  unlockObservatory: "OBSERVATORY",
  unlockSiegeBatteries: "SIEGE_BATTERY",
  unlockHydrogarden: "HYDROGARDEN",
  unlockHydroworksUpgrade: "HYDROWORKS",
  unlockTitaniumRefinery: "TITANIUM_REFINERY",
  unlockUmbriteRefinery: "UMBRITE_REFINERY",
  unlockCrystalRefinery: "CRYSTAL_REFINERY",
  unlockManufactory: "MANUFACTORY",
  unlockIncubationEngine: "INCUBATION_ENGINE",
  unlockCensusHall: "CENSUS_HALL",
  unlockClearingHouse: "CLEARING_HOUSE",
  unlockTradeNexus: "TRADE_NEXUS",
  unlockUmbriteWorks: "UMBRITE_WORKS",
  unlockTitaniumWorks: "TITANIUM_WORKS",
  unlockAetherCondenser: "AETHER_CONDENSER",
  unlockTitaniumSmelter: "TITANIUM_SMELTER",
  unlockUmbriteDistillery: "UMBRITE_DISTILLERY",
  unlockCrystalCutter: "CRYSTAL_CUTTER",
  unlockAmbaricTransformer: "AMBARIC_TRANSFORMER",
  unlockHarborExchange: "HARBOR_EXCHANGE",
  unlockMinistryHall: "MINISTRY_HALL",
  unlockAncillaryDepot: "ANCILLARY_DEPOT",
  unlockVivarium: "VIVARIUM",
  unlockSkyDock: "SKY_DOCK",
  unlockResonanceGrid: "RESONANCE_GRID",
  unlockNeuralWorks: "NEURAL_WORKS",
  unlockAncillaryFactory: "ANCILLARY_FACTORY",
  unlockReserveLattice: "RESERVE_LATTICE",
  unlockTitaniumWeaponsFactory: "TITANIUM_WEAPONS_FACTORY",
  unlockUmbriteWeaponsFactory: "UMBRITE_WEAPONS_FACTORY"
};

const SIGNATURE_BY_REVEAL: Readonly<Record<string, ProspectSignature>> = {
  titanium: "FERROUS_DUST",
  umbrite: "BLACKWOOD_CANOPY",
  crystal: "REFRACTIVE_GROUND"
};

// Structures that answer tight Food capacity, the one need a build-now reason serves.
const FOOD_NEED_BUILDS: ReadonlySet<BuildableStructureType> = new Set(["HYDROGARDEN", "HYDROWORKS"]);

const RESOURCE_LABEL: Record<SlotResource, string> = { FOOD: "Food", TITANIUM: "Titanium", CRYSTAL: "Crystal", UMBRITE: "Umbrite" };

/** How close (in tiles, any direction) a clue must be to your land to count as "nearby". */
export const CLUE_NEARBY_RADIUS = 4;

export type ManifestFitInput = {
  manpower: number;
  hasBuildSite: (type: BuildableStructureType, tech: TechInfo) => boolean;
  ownsFish: boolean;
  /** Whether the player holds anything Aether abilities are cast from; undefined says nothing about it. */
  ownsAetherTower?: boolean | undefined;
  /** Whether the player knows of an enemy's town or resource tile, in sight or remembered; undefined says nothing about it. */
  knowsSiphonTarget?: boolean | undefined;
  resourceSlots: { supply: Record<SlotResource, number>; demand: Record<SlotResource, number> };
  // hasProspectClueNearTerritory over the client's tiles; injected so the
  // caller can memoise it per tile revision (it scans every known tile).
  clueNearTerritory: (signature: ProspectSignature) => boolean;
  surveyReportFor: (resource: OccupationSurveyResource) => OccupationSurveyReport | undefined;
};

export type ManifestFit = {
  goodPickReasons: string[];
  notUsefulYet?: string;
};

// True when a clue tile you can see sits within CLUE_NEARBY_RADIUS of a tile
// you own (clue tiles inside your own land count). Runs over tiles the client already
// holds -- it never reveals anything the map does not show, and the badge
// deliberately says only "nearby", not where.
export const hasProspectClueNearTerritory = (tiles: Iterable<Tile>, me: string, signature: ProspectSignature): boolean => {
  const owned = new Set<string>();
  const clues: Tile[] = [];
  for (const tile of tiles) {
    if (tile.ownerId === me && tile.terrain === "LAND") owned.add(`${tile.x},${tile.y}`);
    if (tile.prospectSignature === signature && prospectClueShownAt(tile)) clues.push(tile);
  }
  const r = CLUE_NEARBY_RADIUS;
  return clues.some((clue) => {
    for (let dy = -r; dy <= r; dy += 1) {
      for (let dx = -r; dx <= r; dx += 1) {
        const x = (((clue.x + dx) % WORLD_WIDTH) + WORLD_WIDTH) % WORLD_WIDTH;
        const y = (((clue.y + dy) % WORLD_HEIGHT) + WORLD_HEIGHT) % WORLD_HEIGHT;
        if (owned.has(`${x},${y}`)) return true;
      }
    }
    return false;
  });
};

// Synthesizers (Titanium Works and friends) are left out of both slot rules:
// their slot use depends on the mode you run them in, and by default
// (SYNTHESIZE) they *supply* the resource -- so "needs Titanium slots" would
// be backwards for exactly the players who need them most.
const unlockedBuildables = (tech: Pick<TechInfo, "effects">): BuildableStructureType[] =>
  Object.entries(tech.effects ?? {})
    .filter(([, value]) => value === true)
    .map(([key]) => BUILDABLE_UNLOCKS[key])
    .filter((type): type is BuildableStructureType => Boolean(type) && !SYNTHESIZER_TYPE_SET.has(type as BuildableStructureType));

const structureName = (type: BuildableStructureType): string => STRUCTURE_DISPLAY_NAMES[type] ?? type;

// "an Ambaric Transformer", "an Umbrite Rig", but "a Mine".
const withArticle = (name: string): string => `${/^[aeiou]/i.test(name) ? "an" : "a"} ${name}`;

const resourceLeadReason = (tech: Pick<TechInfo, "effects">, input: ManifestFitInput): string | undefined => {
  const reveal = typeof tech.effects?.revealResource === "string" ? tech.effects.revealResource.toLowerCase() : undefined;
  const signature = reveal ? SIGNATURE_BY_REVEAL[reveal] : undefined;
  if (!signature) return undefined;
  const resource = prospectSignatureResource(signature);
  const label = resource === "GEMS" ? "Crystal" : RESOURCE_LABEL[resource];
  if (input.surveyReportFor(resource)) return `A town you garrisoned turned up signs of ${label} nearby`;
  if (input.clueNearTerritory(signature)) return `Signs of ${label} near your land. A deposit shows once you see its land`;
  return undefined;
};

const REVEAL_SLOT_RESOURCE: Readonly<Record<string, SlotResource>> = { titanium: "TITANIUM", crystal: "CRYSTAL", umbrite: "UMBRITE", food: "FOOD" };

const revealedSlotResource = (tech: Pick<TechInfo, "effects">): SlotResource | undefined =>
  typeof tech.effects?.revealResource === "string" ? REVEAL_SLOT_RESOURCE[tech.effects.revealResource.toLowerCase()] : undefined;

/**
 * 40 coin for "Reveal Crystal" revealed nothing and said nothing (fast playtest run 13, pt-explorer and pt-oldphone).
 * Says only what the player's own clues and surveys say: the client never knows where an unrevealed deposit is.
 */
const unseenRevealNote = (tech: Pick<TechInfo, "effects">, lead: string | undefined): string | undefined => {
  const revealed = revealedSlotResource(tech);
  return revealed && revealed !== "FOOD" && !lead ? `no signs of ${RESOURCE_LABEL[revealed]} near your land so far` : undefined;
};

// Abilities cast from an Aether Tower: the Manifest alone does nothing until one stands.
const TOWER_ABILITIES: ReadonlyArray<readonly [effect: string, name: string]> = [
  ["unlockNavalInfiltration", "Aether Bridge"],
  ["unlockAetherWall", "Aether Wall"],
  ["unlockAetherEmp", "Aether EMP"],
  ["unlockTerrainShaping", "Terrain Works"],
  ["unlockRevealEmpireStats", "Reveal Empire Stats"],
  // Left out, 210 coin of these said nothing of a tower (fast playtest run 15, pt-techtree).
  ["unlockSurveySweep", "Survey Sweep"],
  ["unlockRevealEmpire", "Reveal Empire"],
  ["unlockSabotage", "Siphon"],
  ["unlockAetherLance", "Aether Purge"],
  ["unlockRetortRecasting", "Retort Transmutation"]
];

/** 70 coin for Aether Bridge, and no word that it needs a tower (fast playtest run 13, pt-explorer). */
const towerNote = (tech: Pick<TechInfo, "effects">, input: ManifestFitInput): string | undefined => {
  if (input.ownsAetherTower !== false) return undefined;
  const ability = TOWER_ABILITIES.find(([effect]) => tech.effects?.[effect] === true);
  if (!ability) return undefined;
  // The tower was only half the way: it takes a Crystal slot too (fast playtest run 14, pt-explorer).
  const slot = structureSlotRequirements("OBSERVATORY").find((requirement) => freeSlots(input, requirement.resource) < requirement.count);
  return `${ability[1]} is cast from an Aether Tower, and you hold none yet. A tower costs ${structureBuildManpowerCost("OBSERVATORY")} manpower${slot ? ` and takes ${slot.count} ${RESOURCE_LABEL[slot.resource]} slot${slot.count === 1 ? "" : "s"}, and you have ${Math.max(0, freeSlots(input, slot.resource))} free` : ""}`;
};

/** 70 coin for Siphon with nothing known to drain, and no word of it (round 7, pt-techtree). */
const noSiphonTargetNote = (tech: Pick<TechInfo, "effects">, input: ManifestFitInput): string | undefined =>
  tech.effects?.unlockSabotage === true && input.knowsSiphonTarget === false ? "Siphon drains an enemy's town or resource tile, and you know of none yet" : undefined;

const freeSlots = (input: ManifestFitInput, resource: SlotResource): number =>
  (input.resourceSlots.supply[resource] ?? 0) - (input.resourceSlots.demand[resource] ?? 0);

export const manifestFit = (tech: TechInfo, input: ManifestFitInput): ManifestFit => {
  const reasons: string[] = [];
  const lead = resourceLeadReason(tech, input);
  if (lead) reasons.push(lead);
  const buildables = unlockedBuildables(tech);
  // One spare Food slot or less is an immediate capacity need. Surplus Food
  // is still described under What you get, but is not a recommendation.
  const needsFood = freeSlots(input, "FOOD") <= 1;
  if (tech.id === "agriculture" && input.ownsFish && needsFood) {
    reasons.push("Your Fish tiles gain +1 Food slot each, helping your tight Food capacity");
  }
  const buildNow = buildables.find(
    (type) =>
      needsFood &&
      FOOD_NEED_BUILDS.has(type) &&
      input.manpower >= structureBuildManpowerCost(type) &&
      structureSlotRequirements(type).every((requirement) => freeSlots(input, requirement.resource) >= requirement.count) &&
      input.hasBuildSite(type, tech)
  );
  if (buildNow) reasons.push(`Your Food capacity is tight, and you can build ${withArticle(structureName(buildNow))} right away`);
  // The resource this Manifest reveals never counts as missing: the Manifest
  // is how you find it (e.g. Aether Resonance Core reveals Crystal and
  // unlocks Crystal-slot Aether Towers).
  const revealed = revealedSlotResource(tech);
  const starved = buildables.map((type) => ({
    type,
    missing: structureSlotRequirements(type).find(
      (requirement) => requirement.resource !== revealed && (input.resourceSlots.supply[requirement.resource] ?? 0) === 0
    )
  }));
  const allStarved = starved.length > 0 && starved.every((entry) => entry.missing);
  const firstStarved = starved[0];
  const starvedNote =
    allStarved && firstStarved?.missing
      ? `${structureName(firstStarved.type)} needs ${RESOURCE_LABEL[firstStarved.missing.resource]} slots, and you hold no ${RESOURCE_LABEL[firstStarved.missing.resource]} yet`
      : undefined;
  const notUsefulYet = starvedNote ?? towerNote(tech, input) ?? noSiphonTargetNote(tech, input) ?? unseenRevealNote(tech, lead);
  return { goodPickReasons: reasons, ...(notUsefulYet ? { notUsefulYet } : {}) };
};
