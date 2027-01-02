import { regimentsCoinPerMinute } from "@border-empires/shared";
import { withRegimentUpkeepLine } from "./regiments/regiment-coin-upkeep-runtime.js";
import { developedNetworkSites } from "./resource-networks/resource-networks.js";
import { installedAfcModuleTechIdsAmong } from "./afc-module-build-access/afc-module-build-access.js";
import { biotaDemandTowns, networkSupplyStatus } from "./resource-networks/resource-network-status.js";
import { afcAgreementCount, applyAfcEnvoyIncome } from "./afc-specializations/afc-coalition.js";
import { applyIntegrityIncomeLine } from "./coin-income-adjustments/coin-income-adjustments.js";
import { DOCK_INCOME_PER_MIN, PASSIVE_INCOME_MULT, type DomainTileState } from "@border-empires/game-domain";
import { buildDockLinksByDockTileKey } from "./dock-network/dock-network.js";
import { buildConnectedTownNetworkForPlayer, dockBaseGoldPerMinuteForPlayer } from "./economy-network/economy-network.js";
import { domainResourceSlotGrant } from "./tech-domain-bridge/tech-domain-bridge.js";
import { townCostRows } from "./town-costs/town-costs.js";
import { createResourceSlotSourceCollector, type ResourceSlotGrant, type ResourceSlotSources, type SlotResource } from "@border-empires/shared";
import { techGrantedFishFoodSlotBonus } from "./tech-domain-bridge/fish-food-slot-bonus.js";
import { slotWaiversForPlayer } from "./tech-domain-bridge/slot-waivers.js";
import {
  type RuntimeState,
  type LivePlayerEconomySnapshot,
  type EconomyBucket,
  keyFor,
  toDomainTile,
  parseTown,
  parseStructure,
  snapshotEconomyPlayer,
  getDomainTilesByKey,
  buildSettledDomainTilesByPlayerId,
  buildFirstThreeTownKeysByPlayer,
  townKeysWithNearbyWar
} from "./snapshot-tile-cache.js";
import {
  emptyStrategic,
  addBucket,
  sortedBuckets,
  strategicProductionPerMinuteForResource,
  strategicResourceForTile,
  structureUpkeepPerMinute,
  converterOutputPerMinute,
  buildStrategicProductionByPlayer,
  buildFedTownKeysByPlayer,
  buildResourceSlotDormancyByPlayer,
  dormantEconomicStructureKeysFromDormancy
} from "./snapshot-economy-helpers.js";
import { buildTownSummary } from "./live-town-summary.js";
import { radiusStructureKeysForSettledTiles } from "./tile-yield-view/tile-yield-view.js";
import { refinerySlotBonusesForParsedTiles } from "./refineries/refinery-slot-supply.js";
import {
  dormantStructureDetailsFromDormancy,
  emptyResourceSlotDormancy,
  resourceSlotDemandForPlayer,
  resourceSlotSupplyForPlayer,
  type DormantStructureDetail
} from "./resource-slot-view/resource-slot-view.js";

export const buildLivePlayerEconomySnapshot = (
  playerId: string,
  runtimeState: RuntimeState
): LivePlayerEconomySnapshot => {
  const tilesByKey = new Map(runtimeState.tiles.map((tile) => [keyFor(tile.x, tile.y), tile] as const));
  const player = runtimeState.players.find((entry) => entry.id === playerId);
  const economyPlayer = snapshotEconomyPlayer(player);
  const peers = new Map(runtimeState.players.flatMap(peer => { const value = snapshotEconomyPlayer(peer); return value ? [[peer.id, value] as const] : []; }));
  const domainTilesByKey = getDomainTilesByKey(runtimeState);
  const settledDomainTilesByPlayerId = buildSettledDomainTilesByPlayerId(runtimeState, domainTilesByKey);
  const dockLinksByDockTileKey = buildDockLinksByDockTileKey(runtimeState.docks ?? []);
  const dormancyByPlayer = buildResourceSlotDormancyByPlayer(runtimeState);
  const dormantEconomicStructureKeys = dormantEconomicStructureKeysFromDormancy(dormancyByPlayer.get(playerId));
  const townNetwork = economyPlayer
    ? buildConnectedTownNetworkForPlayer(economyPlayer, domainTilesByKey, settledDomainTilesByPlayerId.get(playerId) ?? [], {
        maxConnectedTownNames: 16,
        dormantEconomicStructureKeys
      })
    : undefined;
  const firstThreeTownKeys = buildFirstThreeTownKeysByPlayer(runtimeState).get(playerId);
  const nearbyWarTownKeys = townKeysWithNearbyWar(runtimeState);
  const strategicProductionByPlayer = buildStrategicProductionByPlayer(runtimeState);
  const fedTownKeysByPlayer = buildFedTownKeysByPlayer(runtimeState, dormancyByPlayer);
  const fedTownKeys = fedTownKeysByPlayer.get(playerId) ?? new Set<string>();
  const resourceSlots: LivePlayerEconomySnapshot["resourceSlots"] = resourceSlotsForPlayer(playerId, runtimeState);
  // §14.2: reuses the dormancy already computed above for fedTownKeys/
  // dormantEconomicStructureKeys, so this can never disagree with them.
  const dormantStructures = dormantStructureDetailsFromDormancy(dormancyByPlayer.get(playerId) ?? emptyResourceSlotDormancy());
  const sites = player?.effectiveNetworkSupply ?? developedNetworkSites(settledDomainTilesByPlayerId.get(playerId) ?? [], playerId, dormantEconomicStructureKeys, economyPlayer?.techIds, installedAfcModuleTechIdsAmong(playerId, settledDomainTilesByPlayerId.get(playerId) ?? []));
  const bonusSupply = networkSupplyStatus(sites, biotaDemandTowns(playerId, settledDomainTilesByPlayerId.get(playerId) ?? [], domainTilesByKey, dormantEconomicStructureKeys));
  if (bonusSupply) resourceSlots.bonusSupply = bonusSupply;
  const goldSources = new Map<string, EconomyBucket>();
  const goldSinks = new Map<string, EconomyBucket>();
  const townTiers: (string | undefined)[] = [];
  const foodSources = new Map<string, EconomyBucket>();
  const foodSinks = new Map<string, EconomyBucket>();
  const titaniumSources = new Map<string, EconomyBucket>();
  const titaniumSinks = new Map<string, EconomyBucket>();
  const crystalSources = new Map<string, EconomyBucket>();
  const crystalSinks = new Map<string, EconomyBucket>();
  const umbriteSources = new Map<string, EconomyBucket>();
  const umbriteSinks = new Map<string, EconomyBucket>();
  const strategicProductionPerMinute = strategicProductionByPlayer.get(playerId) ?? emptyStrategic();

  for (const tile of runtimeState.tiles) {
    if (tile.ownerId !== playerId || tile.ownershipState !== "SETTLED") continue;
    const resourceKey = strategicResourceForTile(tile.resource);
    const resourceRate = strategicProductionPerMinuteForResource(tile.resource);
    if (resourceKey && resourceRate > 0) {
      const target =
        resourceKey === "FOOD" ? foodSources :
        resourceKey === "TITANIUM" ? titaniumSources :
        resourceKey === "CRYSTAL" ? crystalSources :
        umbriteSources;
      addBucket(target, tile.resource === "FARM" ? "Grain" : tile.resource === "FISH" ? "Fish" : tile.resource === "TITANIUM" ? "Titanium" : tile.resource === "GEMS" ? "Crystal" : "Umbrite", resourceRate, { count: 1, resourceKey });
    }
    const town = buildTownSummary(
      tile,
      player,
      tilesByKey,
      fedTownKeys,
      true,
      townNetwork,
      firstThreeTownKeys,
      nearbyWarTownKeys,
      dormantEconomicStructureKeys,
      false
    );
    if (town) townTiers.push(town.populationTier);
    if (town && town.goldPerMinute > 0) addBucket(goldSources, "Towns", town.goldPerMinute, { count: 1 });
    if (town && (town.foodUpkeepPerMinute ?? 0) > 0) addBucket(foodSinks, "Town", town.foodUpkeepPerMinute ?? 0, { count: 1 });
    if (tile.dockId) {
      const dockGoldPerMinute = economyPlayer
        ? dockBaseGoldPerMinuteForPlayer(toDomainTile(tile), economyPlayer, {
            tiles: domainTilesByKey,
            dockLinksByDockTileKey,
            players: peers,
            dormantEconomicStructureKeys
          }) *
          (player?.incomeMultiplier ?? 1) *
          PASSIVE_INCOME_MULT
        : DOCK_INCOME_PER_MIN * PASSIVE_INCOME_MULT;
      addBucket(goldSources, "Docks", dockGoldPerMinute, { count: 1 });
    }
    // Observatory still carries no separate per-minute flow drain — the
    // CRYSTAL slot occupation itself is its upkeep, so observatoryJson
    // isn't parsed here. Fort and Siege Battery now DO carry a FOOD +
    // resource per-minute drain (structure-upkeep-rebalance) on top of
    // their slot occupation — see structureUpkeepPerMinute above.
    const structure = parseStructure<{ type?: string; status?: string; converterMode?: "SYNTHESIZE" | "EXCHANGE" }>(tile.economicStructureJson);
    if (structure?.status === "active" && structure.type) {
      const upkeep = structureUpkeepPerMinute(structure.type, structure.converterMode);
      if (upkeep.GOLD) addBucket(goldSinks, structure.type, upkeep.GOLD, { count: 1 });
      if (upkeep.FOOD) addBucket(foodSinks, structure.type, upkeep.FOOD, { count: 1 });
      if (upkeep.CRYSTAL) addBucket(crystalSinks, structure.type, upkeep.CRYSTAL, { count: 1 });
      const output = converterOutputPerMinute(structure.type, structure.converterMode);
      if (output.TITANIUM) addBucket(titaniumSources, structure.type, output.TITANIUM, { count: 1 });
      if (output.CRYSTAL) addBucket(crystalSources, structure.type, output.CRYSTAL, { count: 1 });
      if (output.UMBRITE) addBucket(umbriteSources, structure.type, output.UMBRITE, { count: 1 });
      if (output.GOLD) addBucket(goldSources, structure.type, output.GOLD, { count: 1 });
    }
    const fort = parseStructure<{ variant?: string; status?: string }>(tile.fortJson);
    if (fort?.status === "active" && fort.variant) {
      const upkeep = structureUpkeepPerMinute(fort.variant);
      if (upkeep.FOOD) addBucket(foodSinks, fort.variant, upkeep.FOOD, { count: 1 });
      if (upkeep.TITANIUM) addBucket(titaniumSinks, fort.variant, upkeep.TITANIUM, { count: 1 });
    }
    const siegeBattery = parseStructure<{ variant?: string; status?: string }>(tile.siegeBatteryJson);
    if (siegeBattery?.status === "active" && siegeBattery.variant) {
      const upkeep = structureUpkeepPerMinute(siegeBattery.variant);
      if (upkeep.FOOD) addBucket(foodSinks, siegeBattery.variant, upkeep.FOOD, { count: 1 });
      if (upkeep.UMBRITE) addBucket(umbriteSinks, siegeBattery.variant, upkeep.UMBRITE, { count: 1 });
    }
  }

  const grossGold = [...goldSources.values()].reduce((sum, bucket) => sum + bucket.amountPerMinute, 0) + (player?.integrityIncomePerMinute ?? 0);
  for (const row of townCostRows(townTiers, grossGold)) addBucket(goldSinks, row.label, row.coinPerMinute, { count: row.count });

  const paidFor = player?.regimentsPaidFor ?? 0;
  const result = withRegimentUpkeepLine(buildEconomyResult({
    player, strategicProductionPerMinute, resourceSlots, dormantStructures,
    goldSources, goldSinks, foodSources, foodSinks,
    titaniumSources, titaniumSinks, crystalSources, crystalSinks,
    umbriteSources, umbriteSinks,
    fedTownKeys, fedTownKeysByPlayer
  }), regimentsCoinPerMinute(paidFor), paidFor);
  applyIntegrityIncomeLine(result, player?.integrityIncomePerMinute ?? 0);
  const envoyIncome = player?.afcEnvoyIncomePerMinute ?? 0;
  if (!player || envoyIncome <= 0) return result;
  const agreements = afcAgreementCount({ id: player.id, allies: new Set(player.allies), truces: new Set(player.truces ?? []) },
    new Map(runtimeState.players.map(peer => [peer.id, { id: peer.id, allies: new Set(peer.allies) }])));
  return applyAfcEnvoyIncome(result, envoyIncome, agreements);
};

// §5 (resource slots): the cold/reconnect snapshot path has no live
// DomainTileState territory index to reuse — runtimeState.tiles carries
// fort/observatory/siegeBattery/economicStructure as JSON strings, and
// domainTilesByKey/settledDomainTilesByPlayerId (snapshot-tile-cache.ts)
// deliberately don't parse economicStructure (toDomainTile omits it), so
// they can't be reused here without silently under-counting synthesizer/
// Hydrogarden/refinery supply and structure demand. Parse a player-scoped
// view directly from the wire-shaped tiles instead, then hand it to the
// same pure resourceSlotSupplyForPlayer/resourceSlotDemandForPlayer the
// live runtime uses for the build-time gate, so the two paths can never
// compute different numbers for the same territory.
type SlotTileEconomicStructure = DomainTileState["economicStructure"];
type SettledSlotTile = Pick<DomainTileState, "x" | "y" | "resource"> & { economicStructure?: SlotTileEconomicStructure };
type OwnedSlotTile = Pick<DomainTileState, "x" | "y" | "fort" | "observatory" | "siegeBattery" | "economicStructure" | "town" | "ownerId" | "ownershipState">;

const resourceSlotsForPlayer = (
  playerId: string,
  runtimeState: RuntimeState
): { supply: ReturnType<typeof resourceSlotSupplyForPlayer>; demand: ReturnType<typeof resourceSlotDemandForPlayer>; sources?: ResourceSlotSources } => {
  const settledSlotTiles: SettledSlotTile[] = [];
  const ownedSlotTiles: OwnedSlotTile[] = [];
  for (const tile of runtimeState.tiles) {
    if (tile.ownerId !== playerId) continue;
    const economicStructure = parseStructure<SlotTileEconomicStructure>(tile.economicStructureJson);
    if (tile.ownershipState === "SETTLED") {
      settledSlotTiles.push({ x: tile.x, y: tile.y, resource: tile.resource as DomainTileState["resource"], economicStructure });
    }
    ownedSlotTiles.push({
      x: tile.x,
      y: tile.y,
      fort: parseStructure<DomainTileState["fort"]>(tile.fortJson),
      observatory: parseStructure<DomainTileState["observatory"]>(tile.observatoryJson),
      siegeBattery: parseStructure<DomainTileState["siegeBattery"]>(tile.siegeBatteryJson),
      economicStructure,
      // resourceSlotDemandForPlayer only checks tile.town for truthiness (§5.3's
      // town-food-slot-demand rule) — it never reads a specific field, so the
      // wire-parsed Partial<...> from parseTown is safe here despite not
      // satisfying DomainTileState["town"]'s stricter required-field shape.
      town: parseTown(tile) as DomainTileState["town"],
      ownerId: tile.ownerId,
      ownershipState: tile.ownershipState as DomainTileState["ownershipState"]
    });
  }
  const { hydroworksKeys } = radiusStructureKeysForSettledTiles(settledSlotTiles);
  const refineryBonuses = refinerySlotBonusesForParsedTiles(settledSlotTiles, () => getDomainTilesByKey(runtimeState));
  // §23.2: the cold/reconnect path must apply the same slot waivers
  // (fortTitaniumSlotWaiverCount etc) as the live runtime, or a player with
  // Dwarf Kingdom/Supply State/Treasury State/Enduring Realm would see a
  // different (higher) demand total on reconnect than while connected.
  const player = runtimeState.players.find((entry) => entry.id === playerId);
  const waivers = player
    ? slotWaiversForPlayer({ techIds: new Set(player.techIds), domainIds: new Set(player.domainIds) })
    : undefined;
  // Same labelled grants as the live runtime (resource-slot-supply-build.ts), so the
  // Economy panel's rows on login match what PLAYER_UPDATE sends afterwards.
  const upgrade = player ? domainResourceSlotGrant({ domainIds: new Set(player.domainIds), chosenTrickleResource: player.chosenTrickleResource, ...(player.afcScarcityFoodSlots ? { afcScarcityFoodSlots: player.afcScarcityFoodSlots } : {}) }) : undefined;
  // This cold snapshot's player carries no waystation/siphon/relic state; PLAYER_UPDATE adds those.
  const grants: ResourceSlotGrant[] = upgrade ? [upgrade] : [];
  const fishBonus = player ? techGrantedFishFoodSlotBonus(player) : 0;
  const { sink, rows } = createResourceSlotSourceCollector();
  const supply = resourceSlotSupplyForPlayer(settledSlotTiles, hydroworksKeys, refineryBonuses, undefined, fishBonus, sink);
  for (const grant of grants) {
    for (const resource of Object.keys(grant.supply) as SlotResource[]) {
      const count = grant.supply[resource] ?? 0;
      if (count <= 0) continue;
      supply[resource] += count;
      sink(resource, grant.kind, grant.id, count);
    }
  }
  return { supply: player?.effectiveResourceSupply ?? supply, demand: resourceSlotDemandForPlayer(ownedSlotTiles, playerId, waivers), ...(player?.effectiveResourceSources ? { sources: player.effectiveResourceSources } : player?.effectiveResourceSupply ? {} : { sources: rows() }) };
};

type EconomyResultArgs = {
  player: RuntimeState["players"][number] | undefined;
  strategicProductionPerMinute: { FOOD: number; TITANIUM: number; CRYSTAL: number; UMBRITE: number };
  resourceSlots: LivePlayerEconomySnapshot["resourceSlots"];
  dormantStructures: DormantStructureDetail[];
  goldSources: Map<string, EconomyBucket>;
  goldSinks: Map<string, EconomyBucket>;
  foodSources: Map<string, EconomyBucket>;
  foodSinks: Map<string, EconomyBucket>;
  titaniumSources: Map<string, EconomyBucket>;
  titaniumSinks: Map<string, EconomyBucket>;
  crystalSources: Map<string, EconomyBucket>;
  crystalSinks: Map<string, EconomyBucket>;
  umbriteSources: Map<string, EconomyBucket>;
  umbriteSinks: Map<string, EconomyBucket>;
  fedTownKeys: Set<string>;
  fedTownKeysByPlayer: Map<string, Set<string>>;
};

const buildEconomyResult = (args: EconomyResultArgs): LivePlayerEconomySnapshot => {
  const { player, strategicProductionPerMinute } = args;
  const upkeepPerMinute = {
    food: Number([...args.foodSinks.values()].reduce((sum, bucket) => sum + bucket.amountPerMinute, 0).toFixed(4)),
    titanium: Number([...args.titaniumSinks.values()].reduce((sum, bucket) => sum + bucket.amountPerMinute, 0).toFixed(4)),
    umbrite: Number([...args.umbriteSinks.values()].reduce((sum, bucket) => sum + bucket.amountPerMinute, 0).toFixed(4)),
    crystal: Number([...args.crystalSinks.values()].reduce((sum, bucket) => sum + bucket.amountPerMinute, 0).toFixed(4)),
    gold: Number([...args.goldSinks.values()].reduce((sum, bucket) => sum + bucket.amountPerMinute, 0).toFixed(4))
  };
  const incomePerMinute = Number([...args.goldSources.values()].reduce((sum, bucket) => sum + bucket.amountPerMinute, 0).toFixed(4));
  const foodCoverage =
    upkeepPerMinute.food <= 0
      ? 1
      : Math.max(
          0,
          Math.min(
            1,
            (((player?.strategicResources.FOOD ?? 0) + strategicProductionPerMinute.FOOD) / upkeepPerMinute.food)
          )
        );
  return {
    incomePerMinute,
    strategicProductionPerMinute: {
      FOOD: Number(strategicProductionPerMinute.FOOD.toFixed(4)),
      TITANIUM: Number(strategicProductionPerMinute.TITANIUM.toFixed(4)),
      CRYSTAL: Number(strategicProductionPerMinute.CRYSTAL.toFixed(4)),
      UMBRITE: Number(strategicProductionPerMinute.UMBRITE.toFixed(4))
    },
    resourceSlots: args.resourceSlots,
    dormantStructures: args.dormantStructures,
    upkeepPerMinute,
    upkeepLastTick: {
      foodCoverage: Number(foodCoverage.toFixed(4)),
      gold: { contributors: sortedBuckets(args.goldSinks) },
      food: { contributors: sortedBuckets(args.foodSinks) },
      titanium: { contributors: sortedBuckets(args.titaniumSinks) },
      crystal: { contributors: sortedBuckets(args.crystalSinks) },
      umbrite: { contributors: sortedBuckets(args.umbriteSinks) }
    },
    economyBreakdown: {
      GOLD: { sources: sortedBuckets(args.goldSources), sinks: sortedBuckets(args.goldSinks) },
      FOOD: { sources: sortedBuckets(args.foodSources), sinks: sortedBuckets(args.foodSinks) },
      TITANIUM: { sources: sortedBuckets(args.titaniumSources), sinks: sortedBuckets(args.titaniumSinks) },
      CRYSTAL: { sources: sortedBuckets(args.crystalSources), sinks: sortedBuckets(args.crystalSinks) },
      UMBRITE: { sources: sortedBuckets(args.umbriteSources), sinks: sortedBuckets(args.umbriteSinks) }
    },
    fedTownKeys: args.fedTownKeys,
    fedTownKeysByPlayer: args.fedTownKeysByPlayer
  };
};
