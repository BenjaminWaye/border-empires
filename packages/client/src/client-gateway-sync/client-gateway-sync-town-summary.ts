// Town-summary parsing/validation for gateway tile syncing, split out of
// client-gateway-sync.ts to keep that file under the repo's 500-line cap.
import type { Tile } from "../client-types.js";
import type { GatewayTileUpdate } from "./client-gateway-sync.js";

export type TownSummary = NonNullable<Tile["town"]>;
export type PartialTownSummary = Partial<TownSummary>;

const isFiniteNumber = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);

const hasStringArray = (value: unknown): value is string[] => Array.isArray(value) && value.every((entry) => typeof entry === "string");

const isGrowthModifierArray = (value: unknown): value is NonNullable<TownSummary["growthModifiers"]> =>
  Array.isArray(value) &&
  value.every((entry) => {
    if (!entry || typeof entry !== "object") return false;
    const modifier = entry as { label?: unknown; deltaPerMinute?: unknown };
    return (
      (modifier.label === "Recently captured" || modifier.label === "Nearby war" || modifier.label === "Long time peace") &&
      isFiniteNumber(modifier.deltaPerMinute)
    );
  });

const isNextPopulationTierUpgrade = (value: unknown): value is NonNullable<TownSummary["nextPopulationTierUpgrade"]> => {
  if (!value || typeof value !== "object") return false;
  const upgrade = value as { targetTier?: unknown; requiredPopulation?: unknown; goldCost?: unknown; available?: unknown };
  return (
    (upgrade.targetTier === "CITY" || upgrade.targetTier === "GREAT_CITY" || upgrade.targetTier === "METROPOLIS") &&
    isFiniteNumber(upgrade.requiredPopulation) &&
    isFiniteNumber(upgrade.goldCost) &&
    typeof upgrade.available === "boolean"
  );
};

// Minimum population that any real town has. Below this, the summary is partial
// (no real population sent yet, or a zero-default) — the renderer should show
// a "loading" state instead of acting on bogus numbers.
export const MIN_RENDERABLE_TOWN_POPULATION = 500;

const isValidTownType = (value: unknown): value is NonNullable<TownSummary["type"]> =>
  value === "MARKET" || value === "FARMING";

const isValidTownPopulationTier = (value: unknown): value is NonNullable<TownSummary["populationTier"]> =>
  value === "SETTLEMENT" ||
  value === "TOWN" ||
  value === "CITY" ||
  value === "GREAT_CITY" ||
  value === "METROPOLIS";

const isFiniteOptionalNumber = (value: unknown): boolean => value === undefined || isFiniteNumber(value);

const isOptionalBoolean = (value: unknown): boolean => value === undefined || typeof value === "boolean";

// Renderable threshold: the gate the UI uses to decide if it has enough data to
// draw a town card. Foreign towns under satellite reveal carry only public
// fields (type/tier/population/maxPopulation/connected*), and the server
// intentionally strips owner-only economy fields. Population >= 500 is the
// authoritative "this is a real town" signal — anything lower is partial data
// and should drive a spinner state in the overview pane.
export const isRenderableTownSummary = (town: PartialTownSummary | undefined): town is TownSummary =>
  Boolean(
    town &&
      isValidTownType(town.type) &&
      isValidTownPopulationTier(town.populationTier) &&
      isFiniteNumber(town.population) &&
      // A Worldbreaker Shot can leave a real town with a handful of people, and it never grows back.
      (town.population >= MIN_RENDERABLE_TOWN_POPULATION || (town.growthEndedByWorldbreaker === true && town.population > 0)) &&
      isFiniteNumber(town.maxPopulation) &&
      // Tolerate missing private/economy fields — foreign towns under reveal
      // legitimately omit them. Just sanity-check the ones we DO receive.
      isFiniteOptionalNumber(town.baseGoldPerMinute) &&
      isFiniteOptionalNumber(town.supportCurrent) &&
      isFiniteOptionalNumber(town.supportMax) &&
      isFiniteOptionalNumber(town.goldPerMinute) &&
      isFiniteOptionalNumber(town.cap) &&
      isOptionalBoolean(town.isFed) &&
      isFiniteOptionalNumber(town.populationGrowthPerMinute) &&
      isFiniteOptionalNumber(town.connectedTownCount) &&
      isFiniteOptionalNumber(town.connectedTownBonus) &&
      isFiniteOptionalNumber(town.firstThreeTownGoldMult) &&
      isFiniteOptionalNumber(town.firstThreeTownPopGrowthMult) &&
      (town.connectedTownNames === undefined || hasStringArray(town.connectedTownNames)) &&
      (town.tradeNexusTownNames === undefined || hasStringArray(town.tradeNexusTownNames)) &&
      isFiniteOptionalNumber(town.manpowerCurrent) &&
      isFiniteOptionalNumber(town.manpowerCap) &&
      isOptionalBoolean(town.hasManufactory) &&
      isOptionalBoolean(town.manufactoryActive) &&
      isOptionalBoolean(town.hasIncubationEngine) &&
      isOptionalBoolean(town.incubationEngineActive) &&
      isOptionalBoolean(town.hasClearingHouse) && isOptionalBoolean(town.clearingHouseActive) && (town.clearingHouseTownNames === undefined || hasStringArray(town.clearingHouseTownNames)) &&
      isFiniteOptionalNumber(town.foodUpkeepPerMinute) &&
      isFiniteOptionalNumber(town.foodSlotDemand) &&
      (town.growthModifiers === undefined || isGrowthModifierArray(town.growthModifiers)) &&
      (town.nextPopulationTierUpgrade === undefined || isNextPopulationTierUpgrade(town.nextPopulationTierUpgrade))
  );

export const parseGatewayStructureJson = <T>(value?: string): T | undefined => {
  if (!value) return undefined;
  try {
    return JSON.parse(value) as T;
  } catch {
    return undefined;
  }
};

export type GatewayTownIdentity = {
  townType?: Tile["townType"];
  townName?: Tile["townName"];
  townPopulationTier?: Tile["townPopulationTier"];
};

export const gatewayTownIdentity = (
  update: GatewayTileUpdate,
  existing: Tile | undefined,
  town: Tile["town"] | undefined
): GatewayTownIdentity | undefined => {
  const existingType = existing?.town?.type ?? existing?.townType;
  const existingName = existing?.town?.name ?? existing?.townName;
  const existingTier = existing?.town?.populationTier ?? existing?.townPopulationTier;

  if ("townJson" in update && !update.townJson && !("townType" in update) && !("townName" in update) && !("townPopulationTier" in update)) {
    return { townType: undefined, townName: undefined, townPopulationTier: undefined };
  }

  const type = town?.type ?? update.townType ?? existingType;
  const name = town?.name ?? ("townName" in update ? update.townName : existingName);
  const populationTier = town?.populationTier ?? ("townPopulationTier" in update ? update.townPopulationTier : existingTier);

  if (!type && !name && !populationTier) return undefined;
  return {
    townType: type,
    townName: name,
    townPopulationTier: populationTier
  };
};

export type GatewayTownSummaryResult = {
  town: Tile["town"] | undefined;
  // True when a parsed town payload failed the renderable gate. Drives the
  // overview pane's spinner state — distinct from "townType is set" because
  // tile-shell updates can carry townType without a town summary.
  partial: boolean;
};

// The sim's population-growth tick re-sends its stored town record, which
// carries isFed and the growth rate but often not goldPerMinute (that is only
// stamped by the full town summary). Replacing the town wholesale dropped the
// coin figure and the town panel's Coin cell went blank. Keep the previous
// figure only while nothing that drives coin has changed: owner, settled
// state, fed state, tier, and any other coin input the incoming record does
// report. Otherwise drop it, so ownTownDetailRecoveryNeeded re-requests tile
// detail (whose response always carries goldPerMinute) instead of showing a
// stale number.
const COIN_INPUT_FIELDS = [
  "populationTier",
  "supportCurrent",
  "supportMax",
  "connectedTownCount",
  "connectedTownBonus",
  "firstThreeTownGoldMult",
  "hasManufactory",
  "manufactoryActive",
  "hasClearingHouse",
  "clearingHouseActive"
] as const satisfies ReadonlyArray<keyof TownSummary>;

const updatedField = <K extends "ownerId" | "ownershipState">(update: GatewayTileUpdate, existing: Tile | undefined, key: K) => {
  if (!(key in update)) return existing?.[key];
  const value = update[key];
  // Same normalization as normalizeGatewayTileUpdate in client-gateway-sync.ts.
  return typeof value === "string" ? value : undefined;
};

const carriedGoldPerMinute = (
  parsedTown: PartialTownSummary,
  update: GatewayTileUpdate,
  existing: Tile | undefined
): Pick<PartialTownSummary, "goldPerMinute"> => {
  const previousTown = existing?.town;
  const previous = previousTown?.goldPerMinute;
  if (!previousTown || parsedTown.goldPerMinute !== undefined || !isFiniteNumber(previous)) return {};
  if (updatedField(update, existing, "ownerId") !== existing?.ownerId) return {};
  if (updatedField(update, existing, "ownershipState") !== existing?.ownershipState) return {};
  if (parsedTown.isFed !== previousTown.isFed) return {};
  const coinInputChanged = COIN_INPUT_FIELDS.some(
    (field) => parsedTown[field] !== undefined && parsedTown[field] !== previousTown[field]
  );
  if (coinInputChanged) return {};
  return { goldPerMinute: previous };
};

export const gatewayTownSummary = (
  update: GatewayTileUpdate,
  existing: Tile | undefined
): GatewayTownSummaryResult => {
  const existingTown = existing?.town;
  const parsedTown = parseGatewayStructureJson<PartialTownSummary>(update.townJson);
  if ("townJson" in update && !update.townJson) return { town: undefined, partial: false };
  if (parsedTown) {
    const authoritativeTown: PartialTownSummary = {
      ...parsedTown,
      ...carriedGoldPerMinute(parsedTown, update, existing),
      ...(update.townName ? { name: update.townName } : {}),
      ...(update.townType ? { type: update.townType } : {}),
      ...(update.townPopulationTier ? { populationTier: update.townPopulationTier } : {})
    };
    if (isRenderableTownSummary(authoritativeTown)) return { town: authoritativeTown, partial: false };
    return { town: existingTown, partial: !existingTown };
  }
  if (!existingTown) return { town: undefined, partial: false };
  const mergedTown: PartialTownSummary = {
    ...existingTown,
    ...(update.townName ? { name: update.townName } : {}),
    ...(update.townType ? { type: update.townType } : {})
  };
  if (isRenderableTownSummary(mergedTown)) return { town: mergedTown, partial: false };
  return { town: existingTown, partial: false };
};
