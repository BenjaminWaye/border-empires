import { townFoodSlotDemand } from "../client-town-food-demand/client-town-food-demand.js";
import { afcFounderOverviewLines } from "../client-afc-founder/client-afc-founder-line.js";
import { tileCoinPerMinute } from "../client-coin-income/client-coin-income.js";
import { gateTileConstructionActions } from "../client-afc-recovery/client-afc-recovery-actions.js";
import { resourceTileOverviewLines } from "./client-resource-tile-copy.js";
import { townBiotaLineHtml } from "../client-town-biota/client-town-biota-line.js";
import { manpowerPerBatch, isNetworkResource, isDepletedReclamationWorks } from "@border-empires/shared";
import { depletedReclamationWorksLine } from "../client-salvage-tribute/client-salvage-tribute.js";
import { afcEffectMultiplier } from "../client-afc-upgrades/client-afc-effect.js";
import { fortCaptureMenuLines } from "./client-tile-menu-fort-capture-lines.js";
import { battleOverviewLines, battleMenuHeaderStatus } from "../client-battle-progress/client-tracked-battle-progress.js";
import {
  nextTownGrowthUpgrade,
  terrainAdjustedTownManpower,
  type SlotResource
} from "@border-empires/shared";
import { dormantStructureLineHtml, type DormancyField } from "./client-tile-menu-dormancy-line.js";
import { observatoryOverviewLines } from "./client-tile-menu-observatory-lines.js";
import { ownObservatoryMaxShots } from "../client-observatory-rules/client-observatory-rules.js";
import { manufactoryGoldProductionMultiplier } from "@border-empires/game-domain";
import { dockDisplayGoldPerMinute } from "../yield-derivation/yield-derivation.js";
import { resourceSlotProductionHtml } from "./client-tile-resource-slot-production.js";
import { isConverterStructureType } from "../client-converter-menu.js";
import { weaponsFactoryOwnBonusLine } from "../client-weapons-factory-overview/client-weapons-factory-overview.js";
import { resourceLabel, strategicResourceKeyForTile, tileProductionHtml, type StructureInfoKey } from "../client-map-display.js";
import { LAST_SEEN_UNCLAIMED_LABEL, ownershipHelpSubtitleHtml, type OwnershipHelpKind } from "../client-tile-menu-ownership-help/client-tile-menu-ownership-help.js";
import { tileFeatureLeadLines, tileOverviewModifiersForTile } from "../client-tile-overview-modifiers/client-tile-overview-modifiers.js";
import { displayTownPopulationTierLabel } from "../client-town-growth/client-town-growth.js";
import { foreignTileOwnershipLabel, tileMenuOverviewIntroLines, tileMenuSubtitleText } from "../client-tile-menu-copy/client-tile-menu-copy.js";
import { landingGroundMenuLine, type DockLandingState } from "../client-dock-landing-ground/client-dock-landing-ground.js";
import { captureAftermathMenuLines } from "../client-capture-aftermath/client-capture-aftermath.js";
import { captureRecoveryRemainingMsForTile, type TileMenuHeaderStatus } from "../client-tile-menu-status/client-tile-menu-status.js";
import { tileMenuReachHeaderStatus } from "../client-tile-menu-status/client-tile-menu-reach-owners.js";
import type { ReachAuthoritativeState } from "../client-reach-authoritative/client-reach-authoritative.js";
import { tileOverviewUpkeepLines } from "../client-tile-upkeep-view.js"; import type { MusterCommitView } from "../client-muster-commit-tab/client-muster-commit-tab.js";
import { townStatGridHtml } from "../client-town-stat-grid/client-town-stat-grid.js";
import { townModifierGroupsOutsideStatCards, townStatGridModifiersWithZeroCoinReason } from "../client-town-stat-bonuses/client-town-stat-bonuses.js";
import { townTerrainForTile } from "../client-town-terrain-modifiers/client-town-tile-terrain.js";
import { ownTownEconomyFieldsPartial, ownTownGrowthRatePending, tileProductionRequirementLabel, tileTownPartialLoadingRowHtml } from "../client-tile-menu-town-economy/client-tile-menu-town-economy.js";
import { tileOwnerLabelHtml } from "../client-founding-engineer/client-founding-engineer.js";
import type { TileAreaEffectModifier } from "../client-structure-effects/client-structure-effects.js";
import type { DomainInfo, TechInfo, Tile, TileActionDef, TileCombatBreakdown, TileMenuProgressView, TileMenuView, TileOverviewLine } from "../client-types.js";
import { tileMenuTitleForTile } from "./client-tile-menu-title.js";
import { tileMenuTabs } from "./client-tile-menu-tabs.js";
import { afcModuleTabForTile } from "../client-afc-module-tab/client-afc-module-tab.js";
import { regimentBuildActions } from "../client-regiments/client-regiments-build-action.js";

// buildDetailTextForAction lives in its own file now (file-line-cap) — kept
// exported from here too so existing importers of "./client-tile-menu-view.js"
// don't need to change their import path.
export { buildDetailTextForAction } from "../client-tile-action-detail-text/client-tile-action-detail-text.js";
export { ownTownDetailRecoveryNeeded, ownTownEconomyFieldsPartial, tileProductionRequirementLabel } from "../client-tile-menu-town-economy/client-tile-menu-town-economy.js";

// constructionProgressForTile moved to
// ../client-tile-menu-construction-progress/client-tile-menu-construction-progress.ts
// (this file is already over the 500-line growth cap) -- re-exported here so
// existing importers of this path don't need to change.
export { constructionProgressForTile } from "../client-tile-menu-construction-progress/client-tile-menu-construction-progress.js";

// queuedSettlementProgressForTile / queuedBuildProgressForTile moved to
// ../client-tile-menu-queue-progress/client-tile-menu-queue-progress.ts
// (this file is already over the 500-line growth cap).

export const menuOverviewForTile = (
  tile: Tile,
  deps: {
    state: { me: string; tilesRevision?: number; domainIds?: readonly string[]; domainCatalog?: readonly DomainInfo[]; upkeepLastTick?: { foodCoverage?: number }; techCatalog?: readonly TechInfo[]; techIds?: readonly string[]; resourceSlots?: { bonusSupply?: import("@border-empires/shared").NetworkSupplyStatus }; manpowerBreakdown?: { biotaTowns?: import("@border-empires/sim-protocol").BiotaTownStatus[] } } & Partial<DockLandingState>;
    prettyToken: (value: string) => string;
    terrainLabel: (x: number, y: number, terrain: Tile["terrain"]) => string;
    displayTownGoldPerMinute: (tile: Tile) => number;
    populationPerMinuteLabel: (value: number) => string;
    townNextGrowthEtaLabel: (town: NonNullable<Tile["town"]>, options?: { explainUnfed?: boolean }) => string;
    supportedOwnedTownsForTile: (tile: Tile) => Tile[];
    connectedDockCountForTile: (tile: Tile) => number;
    dockSupportedByHarborExchangeForTile?: (tile: Tile) => boolean; // adjacent active owned Harbor Exchange?
    hostileObservatoryProtectingTile: (tile: Tile) => { readonly x: number; readonly y: number } | undefined;
    constructionCountdownLineForTile: (tile: Tile) => string;
    tileHistoryLines: (tile: Tile) => string[];
    isTileOwnedByAlly: (tile: Tile) => boolean;
    areaEffectModifiersForTile: (tile: Tile) => TileAreaEffectModifier[];
    // Returns the ms timestamp at which this tile was first observed missing
    // owner-economy fields. The caller (typically the action-flow wrapper) is
    // responsible for seeding the timestamp on the partial-state transition
    // and clearing it on resolve, so the render itself stays pure.
    townPartialLoadingStartedAt: (tileKey: string) => number;
    // §14.2: dormant/unpowered structure indicator — the resource(s) this
    // tile's given structure field is currently short on, or undefined when
    // it's powered. Only meaningful for the caller's own structures; callers
    // should return undefined for tiles not owned by the viewing player.
    // Optional so existing callers/tests that haven't threaded it through
    // yet just render without a dormancy line.
    dormantResourcesForTile?: (tile: Tile, field: DormancyField) => SlotResource[] | undefined;
    // Progressive Observatory upkeep: this tile's actual current CRYSTAL
    // slot requirement, for the dormancy line above (see dormantStructureLineHtml).
    observatoryCrystalSlotCountForTile?: (tile: Tile) => number;
    // Opens the shared structure detail overlay (tech tree, HUD economy panel) — see client-hud.ts's [data-structure-info] delegate.
    structureInfoButtonHtml: (type: StructureInfoKey, label?: string) => string;
  }
): TileOverviewLine[] => {
  const lines: TileOverviewLine[] = [];
  const modifierLines: TileOverviewLine[] = [];
  const hasOwnedLandState = Boolean(tile.ownerId) && tile.terrain === "LAND";
  const pushLine = (html: string): void => {
    lines.push({ html });
  };
  const pushEffectLine = (name: string, mod: string, tone: "positive" | "negative" | "neutral", options?: { nested?: boolean }): void => {
    modifierLines.push({
      kind: "effect",
      ...(options?.nested ? { nested: true } : {}),
      html: `<span class="tile-overview-effect-name">${name}:</span><span class="tile-overview-effect-mod is-${tone}">${mod}</span>`
    });
  };
  // Unified building modifier display (stage 3): "<count> <Building>"
  // heading followed by that building's own stat lines, indented under it —
  // see menuOverviewForTile's townModifierTotals loop below for the only
  // caller. A plain flat list here read as duplicated info when two
  // different buildings fed the same bare stat name (e.g. two unlabeled
  // "Gold production" lines with different percentages); a heading per
  // building traces every number back to its source.
  const pushModifierGroup = (heading: string, modifiers: Array<{ statLabel: string; valueText: string; tone: "positive" | "negative" | "neutral" }>): void => {
    modifierLines.push({ kind: "group", html: heading });
    for (const modifier of modifiers) pushEffectLine(modifier.statLabel, modifier.valueText, modifier.tone, { nested: true });
  };
  const ownerKind =
    !tile.ownerId
      ? "unclaimed"
      : tile.ownerId === deps.state.me
        ? tile.ownershipState === "FRONTIER"
          ? "mine-frontier"
          : "mine-settled"
        : deps.isTileOwnedByAlly(tile)
          ? "ally"
          : "enemy";
  const productionLabel = tileProductionRequirementLabel(tile, deps.prettyToken);
  const resourceLabelText = tile.resource ? deps.prettyToken(strategicResourceKeyForTile(tile) ?? resourceLabel(tile.resource)) : undefined;
  const productionHtml = tileProductionHtml(tile);
  const isLand = tile.terrain !== "SEA" && tile.terrain !== "COASTAL_SEA" && tile.terrain !== "MOUNTAIN";
  if (isLand) lines.push(...tileFeatureLeadLines(tile, ownerKind, { me: deps.state.me, prettyToken: deps.prettyToken, structureInfoButtonHtml: deps.structureInfoButtonHtml, techCatalog: deps.state.techCatalog ?? [], techIds: deps.state.techIds ?? [] }));
  if (!tile.resource) tileMenuOverviewIntroLines({
    terrain: tile.terrain,
    ownerKind,
    productionLabel,
    resourceLabel: resourceLabelText,
    requiresDevelopment: isNetworkResource(tile.resource),
    isDockEndpoint: Boolean(tile.dockId),
    hasTown: Boolean(tile.town),
    ownershipState: tile.ownershipState
  }).forEach(pushLine);
  lines.push(...resourceTileOverviewLines(tile, { me: deps.state.me, held: deps.state.resourceSlots?.bonusSupply?.supply, tiles: deps.state.tiles, tilesRevision: deps.state.tilesRevision }));
  if (!isLand) return lines;
  const { dockPairs, tiles } = deps.state;
  const landingLine = dockPairs && tiles ? landingGroundMenuLine({ dockPairs, tiles, me: deps.state.me }, tile.x, tile.y) : undefined;
  if (landingLine) pushLine(landingLine);
  if (tile.ownershipState === "SETTLED" && tile.town?.populationTier === "SETTLEMENT") {
    pushLine("Settlements provide starter coin and manpower until they grow into towns.");
  }
  const isSettled = tile.ownershipState === "SETTLED";
  const supportedTowns = tile.ownerId === deps.state.me && isSettled ? deps.supportedOwnedTownsForTile(tile) : [];
  const ownTownEconomyPartial = ownTownEconomyFieldsPartial(tile, deps.state.me);
  const ownTownLoadingTileKey = ownTownEconomyPartial ? `${tile.x},${tile.y}` : "";
  const ownTownLoadingSince = ownTownEconomyPartial ? deps.townPartialLoadingStartedAt(ownTownLoadingTileKey) : 0;
  const pushOwnTownLoadingRow = (label: string): void => {
    if (!ownTownLoadingTileKey) return;
    lines.push({
      kind: "loading",
      html: tileTownPartialLoadingRowHtml(ownTownLoadingTileKey, label, ownTownLoadingSince)
    });
  };
  // Set true when the town's Population/Gold/Manpower(/Support/Food) render
  // as the unified stat grid below instead of individual prose lines — the
  // later Production-line push (after the dock section) checks this so it
  // doesn't duplicate the grid's own Gold card for the same tile.
  let showsTownStatGrid = false;
  if (tile.town) {
    // Foreign towns under satellite reveal carry only public fields; absent owner-only economy
    // fields hide private-info lines instead of rendering misleading defaults like "Town is unfed" or "Support 0/0".
    const hasOwnerEconomyData = typeof tile.town.isFed === "boolean";
    if (!hasOwnedLandState) {
      pushLine("Neutral town. Claim and garrison this tile to start its economy.");
    } else if (!isSettled) {
      pushLine("Garrison this tile to activate the town's economy and start coin income.");
    }
    // No prose income or Unfed line: the stat grid's Coin card says "Unfed · no coin · garrison grain or fish in
    // reach", and a separate "Add more FOOD upkeep coverage" line contradicted it at full coverage.
    if (hasOwnedLandState && isSettled && tile.town.connectedTownCount === 0 && tile.town.populationTier !== "SETTLEMENT") {
      pushLine("Connect this town to other towns to gain bonus coin production.");
    }
    showsTownStatGrid = hasOwnedLandState && isSettled && hasOwnerEconomyData;
    if (showsTownStatGrid) {
      const supportCurrent = Number.isFinite(tile.town.supportCurrent) ? tile.town.supportCurrent : 0;
      const supportMax = Number.isFinite(tile.town.supportMax) ? tile.town.supportMax : 0;
      // FOOD slot demand is what actually gates a town's isFed state (see
      // resource-slot-view.ts's per-town FOOD contributor) — allocation is
      // all-or-nothing per town, so "satisfied" is either the full demand
      // (fed) or 0 (unfed), never a partial count. The simulation stamps it
      // after upgrade waivers and the Ministry Hall reduction.
      const foodDemand = townFoodSlotDemand(tile.town);
      // The sim's own isFed, as HUD v2's tile facts and town screen read it. Fed is a FOOD *slot* allocation, not the
      // empire's food-stock coverage: overriding it to fed at full coverage hid a real Unfed town (0 coin, no reason).
      const townForGrowth = tile.town;
      const effectiveFed = Boolean(townForGrowth.isFed);
      const growthRatePending = ownTownGrowthRatePending(tile.town);
      const { terrainProfile, coastal } = townTerrainForTile(tile, tile.town);
      const tierManpower = terrainAdjustedTownManpower(tile.town.populationTier, terrainProfile, coastal);
      // tileCoinPerMinute is every surface's per-tile coin source, so this
      // card never disagrees with the Towns list or the town screen.
      const goldPerDay = tileCoinPerMinute(tile) * 1440;
      const nextTierPopulation = nextTownGrowthUpgrade(tile.town.populationTier, tile.town.population)?.requiredPopulation;
      lines.push({
        kind: "statgrid",
        html: townStatGridHtml({
          population: Math.round(tile.town.population),
          maxPopulation: Math.round(tile.town.maxPopulation),
          ...(nextTierPopulation !== undefined ? { nextTierPopulation } : {}),
          populationTierLabel: displayTownPopulationTierLabel(tile.town.populationTier),
          growthText: tile.town.growthEndedByWorldbreaker
            ? deps.townNextGrowthEtaLabel(townForGrowth)
            : !effectiveFed
            ? "Growth paused — town is unfed"
            : growthRatePending
              ? "Growth rate loading…"
              : `${deps.populationPerMinuteLabel(tile.town.populationGrowthPerMinute ?? 0)} — ${deps.townNextGrowthEtaLabel(townForGrowth, { explainUnfed: tile.ownerId === deps.state.me })}`,
          growthTone: !effectiveFed || tile.town.growthEndedByWorldbreaker ? "warn" : growthRatePending ? "neutral" : "positive",
          goldPerDayLabel: goldPerDay.toLocaleString(undefined, { minimumFractionDigits: 1, maximumFractionDigits: 1 }),
          manpowerCapLabel: tierManpower.cap.toLocaleString(),
          manpowerRegenLabel: `+${Math.round(manpowerPerBatch(tierManpower.regenPerMinute))} per batch base regen`,
          ...townStatGridModifiersWithZeroCoinReason(tile, townForGrowth, goldPerDay, terrainProfile, coastal),
          ...(tile.town.populationTier !== "SETTLEMENT" ? { support: { current: supportCurrent, max: supportMax } } : {}),
          ...(foodDemand > 0 ? { food: { satisfied: tile.town.isFed ? foodDemand : 0, demand: foodDemand, fed: Boolean(tile.town.isFed) } } : {})
        })
      });
      const biotaLine = townBiotaLineHtml(`${tile.x},${tile.y}`, tile.town.populationTier, deps.state.manpowerBreakdown?.biotaTowns, { terrainProfile, coastal });
      if (biotaLine) pushLine(biotaLine);
    } else if (ownTownEconomyPartial) {
      pushOwnTownLoadingRow("Support");
      pushOwnTownLoadingRow("Food");
      pushLine(`Population ${Math.round(tile.town.population).toLocaleString()} • ${displayTownPopulationTierLabel(tile.town.populationTier)}`);
      pushOwnTownLoadingRow("Growth");
      pushOwnTownLoadingRow("Manpower");
    } else {
      pushLine(`Population ${Math.round(tile.town.population).toLocaleString()} • ${displayTownPopulationTierLabel(tile.town.populationTier)}`);
    }
    // Unified building modifier display (stage 3): one "<count> <Building>"
    // heading per support-ring building type, with that building's own
    // stat lines nested under it (e.g. "3 Ancillary Depots" → Manpower cap:
    // +450) — see pushModifierGroup above.
    if (isSettled && hasOwnerEconomyData) {
      for (const group of showsTownStatGrid ? townModifierGroupsOutsideStatCards(tile.town) : tile.town.townModifierTotals ?? []) {
        pushModifierGroup(group.heading, group.modifiers);
      }
    }
  } else if (tile.townDataPartial) {
    // We received a town payload but it failed the renderable gate
    // (population missing or below the 500 floor). Treat as in-flight and
    // let the player capture a debug log if it stays stuck.
    const tileKey = `${tile.x},${tile.y}`;
    lines.push({
      kind: "loading",
      html:
        `<div class="tile-town-loading" role="status" aria-live="polite">` +
        `<span class="tile-town-loading-spinner" aria-hidden="true"></span>` +
        `<span class="tile-town-loading-label">Loading town details…</span>` +
        `<button type="button" class="tile-town-debug-btn" data-tile-debug-download="${tileKey}">Download debug log</button>` +
        `</div>`
    });
  } else if (tile.resource && tile.ownershipState === "SETTLED" && !productionHtml) {
    const slotHtml = resourceSlotProductionHtml(tile);
    if (slotHtml) pushLine(`Production: ${slotHtml}`);
  }
  if (tile.dockId && tile.ownershipState === "SETTLED") {
    const connectedDockCount = tile.dock?.connectedDockCount ?? deps.connectedDockCountForTile(tile);
    // tile.dock?.goldPerMinute is never populated over the wire; dockDisplayGoldPerMinute mirrors dockBaseGoldPerMinuteForPlayer's real fallback instead of a flat constant.
    const supportedByHarborExchange = deps.dockSupportedByHarborExchangeForTile?.(tile) ?? false;
    const goldPerMinute = tile.dock?.goldPerMinute ?? dockDisplayGoldPerMinute(connectedDockCount, supportedByHarborExchange);
    pushLine(`Dock income ${(goldPerMinute * 1440).toFixed(1)} coin/day`);
    pushLine(connectedDockCount === 0
      ? "Not connected to any other docks yet."
      : `Connected to ${connectedDockCount} dock${connectedDockCount === 1 ? "" : "s"}.`);
    if (connectedDockCount === 0) pushLine("Connect this dock to other docks to gain bonus coin production.");
    if (tile.dock?.modifiers?.length) {
      for (const modifier of tile.dock.modifiers) {
        pushLine(`${modifier.label}: +${modifier.percent.toFixed(0)}% (+${(modifier.deltaGoldPerMinute * 1440).toFixed(1)} coin/day)`);
      }
    }
  }
  if (ownTownEconomyPartial) {
    pushOwnTownLoadingRow("Production");
  } else if (productionHtml && hasOwnedLandState && isSettled && !showsTownStatGrid) {
    // The stat grid's own Coin card already covers this for a town tile
    // with full owner-economy data — this line stays for everything else
    // (resource-producing non-town tiles, docks-in-progress, partial
    // foreign-town public views, etc.).
    pushLine(`Production: ${productionHtml}`);
  }
  if (ownTownEconomyPartial) {
    pushOwnTownLoadingRow("Upkeep");
  } else if (hasOwnedLandState && isSettled) {
    lines.push(...tileOverviewUpkeepLines(tile));
  }
  if (supportedTowns.length === 1) {
    const town = supportedTowns[0];
    if (town) {
      pushLine(town.town?.name ? `Support tile for ${town.town.name}.` : `Support tile for nearby town at (${town.x}, ${town.y}).`);
      // manufactory-stacking task: Manufactories stack additively now, so "already has
      // a Manufactory" must not read as a discouragement to build another — show
      // the current count/bonus instead.
      if (town.town?.manufactoryCount) {
        const currentMult = manufactoryGoldProductionMultiplier(town.town.manufactoryCount, Boolean(town.town.clearingHouseActive), afcEffectMultiplier(deps.state.domainIds, "clearingHouseUpliftMult"));
        pushLine(`Nearby town has ${town.town.manufactoryCount} active ${town.town.manufactoryCount === 1 ? "Manufactory" : "Manufactories"} (+${Math.round((currentMult - 1) * 100)}% town coin production).`);
      }
      if (town.town?.hasIncubationEngine) pushLine("Nearby town already has an Incubation Engine.");
      if (!tile.economicStructure) pushLine("Town buildings like Manufactories and Incubation Engines must be built on support tiles.");
    }
  } else if (supportedTowns.length > 1) {
    pushLine("This support tile touches multiple towns.");
  }
  for (const line of observatoryOverviewLines(tile, { me: deps.state.me, nowMs: Date.now(), ownMaxShots: ownObservatoryMaxShots(deps.state), hostileObservatoryProtectingTile: deps.hostileObservatoryProtectingTile, dormantResourcesForTile: deps.dormantResourcesForTile, observatoryCrystalSlotCountForTile: deps.observatoryCrystalSlotCountForTile })) pushLine(line);
  const captureRecoveryRemainingMs = captureRecoveryRemainingMsForTile(tile);
  const structureRecentlyCaptured = captureRecoveryRemainingMs !== undefined;
  for (const line of captureAftermathMenuLines(tile)) pushLine(line);
  if (tile.fort?.status === "active") {
    const dormantLine = dormantStructureLineHtml(tile, "fort", deps.dormantResourcesForTile?.(tile, "fort"));
    if (dormantLine) pushLine(dormantLine);
  }
  if (tile.siegeBattery?.status === "active") {
    const dormantLine = dormantStructureLineHtml(tile, "siegeBattery", deps.dormantResourcesForTile?.(tile, "siegeBattery"));
    if (dormantLine) pushLine(dormantLine);
  }
  if (tile.economicStructure) {
    if (tile.economicStructure.status === "removing") {
      pushLine("Removal is underway. Income, upkeep, and structure effects are currently disabled.");
    }
    if (isDepletedReclamationWorks(tile)) pushLine(depletedReclamationWorksLine(tile.ownerId === deps.state.me));
    if (isConverterStructureType(tile.economicStructure.type)) {
      if (tile.economicStructure.status === "active") {
        // No status/lock line here — see converter-mode-flip plan: the
        // "selling off its slot" status line and "Mode flip available in Xm"
        // cooldown line were removed from the overview per user decision.
      } else if (structureRecentlyCaptured) {
        pushLine("Recently captured. Structure stays offline during capture shock and contributes no output or upkeep until the timer ends.");
      } else if (tile.economicStructure.disabledUntil && tile.economicStructure.disabledUntil > Date.now()) {
        pushLine("Structure is disabled while recovering from overload and currently contributes no output or upkeep.");
      } else if (tile.economicStructure.inactiveReason === "upkeep") {
        pushLine("Structure shut down after coin upkeep ran out and must be manually re-enabled before it contributes output or upkeep again.");
      } else if (tile.economicStructure.inactiveReason === "manual") {
        pushLine("Structure is manually disabled and currently contributes no output or upkeep until you re-enable it.");
      } else if (tile.economicStructure.status === "inactive") {
        pushLine("Structure is disabled and currently contributes no output or upkeep.");
      }
    } else if (structureRecentlyCaptured) {
      pushLine("Recently captured. Structure stays offline during capture shock and contributes no output or upkeep until the timer ends.");
    } else if (tile.economicStructure.status === "inactive") {
      pushLine("Structure is inactive and currently contributes no output or upkeep.");
    }
    if (tile.economicStructure.status === "active") {
      const dormantLine = dormantStructureLineHtml(tile, "economicStructure", deps.dormantResourcesForTile?.(tile, "economicStructure"));
      if (dormantLine) pushLine(dormantLine);
      const ownBonusLine = tile.ownerId === tile.economicStructure.ownerId ? weaponsFactoryOwnBonusLine(tile, tile.ownerId === deps.state.me ? afcEffectMultiplier(deps.state.domainIds, "factoryDefenseContributionMult") : 1) : undefined;
      if (ownBonusLine) pushLine(ownBonusLine);
    }
  }
  for (const modifier of tileOverviewModifiersForTile(tile, { omitTownCoinLines: showsTownStatGrid })) {
    pushEffectLine(modifier.reason, modifier.effect, modifier.tone);
  }
  for (const modifier of deps.areaEffectModifiersForTile(tile)) {
    pushEffectLine(modifier.reason, modifier.effect, modifier.tone);
  }
  if (modifierLines.length > 0) {
    lines.push({ html: "Modifiers", kind: "section" });
    lines.push(...modifierLines);
  }
  if (tile.fort?.status === "removing") {
    pushLine("Fort removal is underway. Defensive fortification from this tile is currently disabled.");
  }
  if (tile.observatory?.status === "removing") {
    pushLine("Aether Tower removal is underway. Vision, protection, and crystal-casting effects are currently disabled.");
  }
  if (tile.siegeBattery?.status === "removing") {
    pushLine("Siege Battery removal is underway. Attack bonuses from this tile are currently disabled.");
  }
  const construction = deps.constructionCountdownLineForTile(tile);
  if (construction) pushLine(construction);
  for (const historyLine of deps.tileHistoryLines(tile)) pushLine(historyLine);
  // Last, so its "Defense" heading never adopts lines from unrelated sections.
  lines.push(...fortCaptureMenuLines(deps.state, tile));
  return lines;
};

/**
 * A tile's actions with construction gated, before they are split into tabs: the one path both the menu below
 * and the phone plot pick (client-hud-v2-town-build-target.ts tileBuildings) read, so the two cannot drift.
 */
export const tileMenuGatedActions = (
  tile: Tile,
  deps: { menuActionsForSingleTile: (tile: Tile) => TileActionDef[]; state: { afcRecovery?: import("@border-empires/shared").AfcRecoveryState | undefined; tiles?: ReadonlyMap<string, Tile> } }
): TileActionDef[] => gateTileConstructionActions(deps.menuActionsForSingleTile(tile), deps.state, tile);

export const tileMenuViewForTile = (
  tile: Tile,
  deps: {
    menuActionsForSingleTile: (tile: Tile) => TileActionDef[];
    splitTileActionsIntoTabs: (actions: TileActionDef[]) => { actions: TileActionDef[]; buildings: TileActionDef[]; crystal: TileActionDef[]; lockedBuildings?: TileActionDef[] };
    settlementProgressForTile: (x: number, y: number) => TileMenuProgressView | undefined;
    captureProgressForTile: (tile: Tile) => TileMenuProgressView | undefined; incomingAttackProgressForTile?: (tile: Tile) => TileMenuProgressView | undefined;
    queuedSettlementProgressForTile: (tile: Tile) => TileMenuProgressView | undefined;
    queuedBuildProgressForTile: (tile: Tile) => TileMenuProgressView | undefined;
    queuedExpandProgressForTile: (tile: Tile) => TileMenuProgressView | undefined;
    queuedWaypointProgressForTile: (tile: Tile) => TileMenuProgressView | undefined;
    queuedAutoSettleNextForTile: (tile: Tile) => TileMenuProgressView["queuedNext"];
    constructionProgressForTile: (tile: Tile) => TileMenuProgressView | undefined;
    menuOverviewForTile: (tile: Tile) => TileOverviewLine[];
    prettyToken: (value: string) => string;
    playerNameForOwner: (ownerId?: string | null) => string | undefined;
    terrainLabel: (x: number, y: number, terrain: Tile["terrain"]) => string;
    isTileOwnedByAlly: (tile: Tile) => boolean;
    combatBreakdownForTile?: (tile: Tile) => TileCombatBreakdown | undefined; musterCommit?: MusterCommitView | undefined;
    state: { me: string; manpower?: number; tiles?: ReadonlyMap<string, Tile>; afcRecovery?: import("@border-empires/shared").AfcRecoveryState | undefined; dukePlayers?: ReadonlySet<string>; techCatalog?: readonly TechInfo[]; tileActionMenu?: { currentTileKey: string; afcArmFocus?: { socket: number } | undefined } } & Partial<ReachAuthoritativeState>;
    /**
     * True when this tile is the target of the player's own in-progress
     * frontier expansion — not owned yet, but about to be. Actions/tabs are
     * then derived from a virtual FRONTIER-owned copy of the tile so a
     * building can be picked and queued (settle + build) ahead of time; it
     * fires once the expansion resolves and ownership actually lands (see
     * autoSettleTargets/autoBuildTargets).
     */
    pendingOwnershipTile?: boolean;
  }
): TileMenuView => {
  const actionSourceTile: Tile = deps.pendingOwnershipTile ? { ...tile, ownerId: deps.state.me, ownershipState: "FRONTIER" } : tile;
  const actions = tileMenuGatedActions(actionSourceTile, deps);
  const actionTabs = deps.splitTileActionsIntoTabs(actions);
  const combatBreakdown = actionTabs.actions.some((action) => action.id === "launch_attack")
    ? deps.combatBreakdownForTile?.(tile)
    : undefined;
  const settlement = deps.settlementProgressForTile(tile.x, tile.y);
  const capture = deps.captureProgressForTile(tile); const incomingAttack = capture && capture.title !== "Battle resolved" ? undefined : deps.incomingAttackProgressForTile?.(tile);
  const queuedSettlement = deps.queuedSettlementProgressForTile(tile);
  const queuedBuild = deps.queuedBuildProgressForTile(tile);
  const queuedExpand = deps.queuedExpandProgressForTile(tile);
  const queuedWaypoint = deps.queuedWaypointProgressForTile(tile);
  const construction = deps.constructionProgressForTile(tile);
  const battleResolution = capture?.title === "Battle resolved" ? capture : undefined;
  const primaryProgress = (battleResolution ? undefined : capture) ?? incomingAttack ?? settlement ?? queuedSettlement ?? queuedBuild ?? queuedExpand ?? queuedWaypoint ?? construction ?? battleResolution;
  // "then:" annotation only applies to whatever's actively running (usually
  // the capture card for an in-flight EXPAND) -- a queued settlement/build
  // has its own card already. Copies rather than mutates the builder's
  // returned object, since it isn't guaranteed to be a fresh literal.
  const queuedNext = primaryProgress && primaryProgress !== queuedSettlement && primaryProgress !== queuedBuild ? deps.queuedAutoSettleNextForTile(tile) : undefined;
  const progress = primaryProgress && queuedNext ? { ...primaryProgress, queuedNext } : primaryProgress;
  const buildBlockedByQueue = Boolean(queuedBuild);
  const visibleBuildings = buildBlockedByQueue ? [] : [...actionTabs.buildings, ...regimentBuildActions(tile, deps.state)];
  // Only the open menu's own tile spotlights the arm the player tapped to open it.
  const armFocus = deps.state.tileActionMenu?.currentTileKey === `${tile.x},${tile.y}` ? deps.state.tileActionMenu.afcArmFocus?.socket : undefined;
  const modules = afcModuleTabForTile(tile, deps.state.techCatalog ?? [], actions, deps.state.me, Date.now(), armFocus, deps.playerNameForOwner);
  if (modules) actionTabs.actions = actionTabs.actions.filter((action) => !action.id.startsWith("redeploy_afc_module:"));
  const canShowBuildingsTab =
    !buildBlockedByQueue &&
    actionSourceTile.ownerId === deps.state.me &&
    (tile.terrain === "LAND" || Boolean(tile.dockId));
  const tabs = tileMenuTabs({ progress: Boolean(progress), modules: Boolean(modules), actions: actionTabs.actions.length > 0, buildings: visibleBuildings.length > 0 || canShowBuildingsTab, crystal: actionTabs.crystal.length > 0, commit: Boolean(deps.musterCommit) });
  const regionLabel = [foreignTileOwnershipLabel(tile, deps.state.me), tile.regionType ? deps.prettyToken(tile.regionType) : undefined].filter(Boolean).join(" · ") || undefined;
  const foreignOwnerLabel = tile.ownerId ? (deps.playerNameForOwner(tile.ownerId) ?? tile.ownerId.slice(0, 8)) : undefined;
  const ownerLabel =
    (tile.terrain === "SEA" || tile.terrain === "COASTAL_SEA")
      ? actions.length > 0
        ? "Crossing route"
        : "Open sea"
      : !tile.ownerId
        ? tile.fogged ? LAST_SEEN_UNCLAIMED_LABEL : "Unclaimed"
        : tile.ownerId === deps.state.me
          ? tile.ownershipState === "FRONTIER"
            ? "Your frontier"
            : "Your garrisoned land"
          : (foreignOwnerLabel ?? "Unknown empire");
  const isForeignLandOwner = Boolean(tile.ownerId) && tile.ownerId !== deps.state.me && tile.terrain !== "SEA" && tile.terrain !== "COASTAL_SEA";
  const ownerLabelIsAlly = isForeignLandOwner && deps.isTileOwnedByAlly(tile);
  // Routed through tileOwnerLabelHtml for any foreign owner, so the name is clickable (data-player-name-id opens their profile card).
  const ownershipHelpKind: OwnershipHelpKind | undefined = tile.terrain !== "LAND" ? undefined : !tile.ownerId ? (tile.fogged ? "last-seen-unclaimed" : "unclaimed") : tile.ownerId === deps.state.me ? (tile.ownershipState === "FRONTIER" ? "frontier" : "settled") : undefined;
  const subtitleHtml = isForeignLandOwner ? [tileOwnerLabelHtml(ownerLabel, tile.ownerId, ownerLabelIsAlly, Boolean(tile.ownerId && deps.state.dukePlayers?.has(tile.ownerId))), regionLabel ?? ""].filter(Boolean).join(" · ") : ownershipHelpKind ? ownershipHelpSubtitleHtml(ownershipHelpKind, ownerLabel, regionLabel) : undefined;
  const { titleLabel, townCharacter } = tileMenuTitleForTile(tile, deps.prettyToken, deps.terrainLabel);
  const headerStatus: TileMenuHeaderStatus | undefined = tileMenuReachHeaderStatus(deps.state, tile, deps.playerNameForOwner, () => battleMenuHeaderStatus(incomingAttack ?? capture)); return {
    title: `${titleLabel} (${tile.x}, ${tile.y})`,
    ...(townCharacter ? { townCharacter } : {}),
    ...(tile.town ? { isTownTile: true } : {}),
    subtitle: tileMenuSubtitleText(ownerLabel, regionLabel),
    ...(subtitleHtml ? { subtitleHtml } : {}),
    ...(headerStatus ? { statusText: headerStatus.text, statusTone: headerStatus.tone, ...(headerStatus.helpText ? { statusHelpText: headerStatus.helpText } : {}) } : {}),
    tabs,
    ...(modules ? { modules } : {}),
    overviewLines: [...afcFounderOverviewLines(tile, deps.playerNameForOwner, deps.state.me), ...battleOverviewLines(incomingAttack ?? capture), ...deps.menuOverviewForTile(tile)],
    actions: actionTabs.actions,
    buildings: visibleBuildings,
    ...(!buildBlockedByQueue && actionTabs.lockedBuildings?.length ? { lockedBuildings: actionTabs.lockedBuildings } : {}),
    crystal: actionTabs.crystal,
    ...(progress ? { progress } : {}),
    ...(construction || queuedBuild ? { work: [construction, queuedBuild].filter((w): w is TileMenuProgressView => Boolean(w)) } : {}),
    ...(combatBreakdown ? { combatBreakdown } : {}), ...(deps.musterCommit ? { commit: deps.musterCommit } : {})
  };
};
