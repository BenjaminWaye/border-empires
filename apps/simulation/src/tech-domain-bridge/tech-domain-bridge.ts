import { afcInstallationPreviews } from "../afc-specializations/afc-installation-previews.js";
import { afcPlayerStatePayload, afcInstallAllowed } from "../afc-specializations/afc-player-state.js";
import { usesAfcSpecializations, TRICKLE_RESOURCE_KEYS, manifestGoldRequirement, pricedManifestCount, type ChosenTrickleResource } from "@border-empires/shared";
import type { DomainPlayer, DomainTileState } from "@border-empires/game-domain";
import { techCatalogIdentityMetadata } from "./tech-catalog-identity-metadata.js";
import { VISION_RADIUS, type ResourceSlotGrant, type SlotResource } from "@border-empires/shared";
import { estimateIncomePerMinuteFromTiles } from "../player-runtime-summary.js";
import { goldCostForTechResearch } from "../tech-wonder-gold-discount.js";
import { weaponsFactoryCountsForPlayer, appendWeaponsFactoryBreakdownEntries, type WeaponsFactoryBreakdownCounts } from "./weapons-factory-mod-breakdown.js";
import { grantAmbaricTransformerUnlockIfLinked } from "./tech-ambaric-transformer-unlock.js";
import { claimedMonumentUnlockTechIds, monumentAlreadyBuiltRejectReason } from "./tech-monument-unlock-lock.js";
import { techTree, techEntryById, domainEntryById, domainCatalogForPlayer, openDomainChoices, reachableDomainChoices } from "./tech-domain-catalogs.js";
export { TECH_TREE_PATH, DOMAIN_TREE_PATH, techEntryById, domainEntryById, reachableDomainChoices } from "./tech-domain-catalogs.js";
import type { ModBreakdown, StatMods } from "./tech-domain-bridge-types.js";

export type { DomainCatalogEntry, ManifestCategory, ModBreakdown, TechCatalogEntry } from "./tech-domain-bridge-types.js";

export type StrategicCounts = Partial<Record<"FOOD" | "TITANIUM" | "CRYSTAL" | "UMBRITE", number>>;
type TileResource = NonNullable<DomainTileState["resource"]>;
type RawResourceCounts = Partial<Record<TileResource, number>>;

export type AiProgressionPlannerTile = {
  ownerId?: string | undefined;
  ownershipState?: string | undefined;
  resource?: string | undefined;
  town?: unknown;
  dockId?: string | undefined;
};

export type AiProgressionPlayer = {
  id: string;
  points: number;
  techIds: readonly string[];
  manifestsGifted?: number;
  domainIds?: readonly string[];
  strategicResources?: StrategicCounts;
  settledTileCount?: number;
  afcUpgradeRuleset?: "afc-v1";
};

export type AiProgressionChoice = {
  id: string;
  score: number;
  affordable: boolean;
  goldCost: number;
  resourceCost: StrategicCounts;
};

export const toResources = (
  cost?: Partial<Record<"gold" | "food" | "iron" | "crystal" | "supply", number>>
): StrategicCounts => ({
  ...(typeof cost?.food === "number" && cost.food > 0 ? { FOOD: cost.food } : {}),
  ...(typeof cost?.iron === "number" && cost.iron > 0 ? { TITANIUM: cost.iron } : {}),
  ...(typeof cost?.crystal === "number" && cost.crystal > 0 ? { CRYSTAL: cost.crystal } : {}),
  ...(typeof cost?.supply === "number" && cost.supply > 0 ? { UMBRITE: cost.supply } : {})
});

export const rawResourceCountsForPlayer = (playerId: string, tiles: Iterable<AiProgressionPlannerTile>): RawResourceCounts => {
  const counts: RawResourceCounts = {};
  for (const tile of tiles) {
    if (tile.ownerId !== playerId || tile.ownershipState !== "SETTLED" || !tile.resource) continue;
    const resource = tile.resource as TileResource;
    counts[resource] = (counts[resource] ?? 0) + 1;
  }
  return counts;
};

export const reachableTechChoices = (ownedTechIds: string[], excludeTechIds?: ReadonlySet<string>): string[] =>
  techTree.techs
    .filter((tech) => {
      if (ownedTechIds.includes(tech.id)) return false;
      if (excludeTechIds?.has(tech.id)) return false;
      const prereqs = tech.prereqIds ?? [];
      return prereqs.every((techId) => ownedTechIds.includes(techId));
    })
    .map((tech) => tech.id);

export const techDepth = (techId: string): number => {
  const seen = new Set<string>();
  const walk = (id: string): number => {
    if (seen.has(id)) return 0;
    seen.add(id);
    const tech = techEntryById.get(id);
    if (!tech) return 0;
    const prereqs = tech.prereqIds ?? [];
    if (prereqs.length === 0) return 0;
    return Math.max(...prereqs.map((nextId) => walk(nextId))) + 1;
  };
  return walk(techId);
};

export const hasResources = (required: StrategicCounts, available: StrategicCounts): boolean =>
  Object.entries(required).every(([resource, amount]) => (available[resource as keyof StrategicCounts] ?? 0) >= (amount ?? 0));

export const playerWorldFlags = (playerId: string, tiles: Iterable<AiProgressionPlannerTile>): Set<string> => {
  const flags = new Set<string>();
  for (const tile of tiles) {
    if (tile.ownerId !== playerId || tile.ownershipState !== "SETTLED") continue;
    if (tile.resource === "TITANIUM") flags.add("active_titanium_site");
    if (tile.resource === "GEMS") flags.add("active_crystal_site");
    if (tile.town) flags.add("active_town");
    if (tile.dockId) flags.add("active_dock");
  }
  return flags;
};

export const recomputeMods = (player: Pick<DomainPlayer, "techIds" | "domainIds">): StatMods => {
  const next: StatMods = { attack: 1, defense: 1, income: 1, vision: 1 };
  for (const techId of player.techIds) {
    const tech = techEntryById.get(techId);
    if (!tech?.mods) continue;
    next.attack *= tech.mods.attack ?? 1;
    next.defense *= tech.mods.defense ?? 1;
    next.income *= tech.mods.income ?? 1;
    next.vision *= tech.mods.vision ?? 1;
  }
  for (const domainId of player.domainIds ?? []) {
    const domain = domainEntryById.get(domainId);
    if (!domain?.mods) continue;
    next.attack *= domain.mods.attack ?? 1;
    next.defense *= domain.mods.defense ?? 1;
    next.income *= domain.mods.income ?? 1;
    next.vision *= domain.mods.vision ?? 1;
  }
  return next;
};

const emptyModBreakdown = (): ModBreakdown => ({
  attack: [{ label: "Base", mult: 1 }],
  defense: [{ label: "Base", mult: 1 }],
  income: [{ label: "Base", mult: 1 }],
  vision: [{ label: "Base", mult: 1 }]
});

const addModBreakdownEntry = (
  breakdown: ModBreakdown,
  label: string,
  mods: Partial<StatMods> | undefined
): void => {
  if (!mods) return;
  for (const key of ["attack", "defense", "income", "vision"] as const) {
    const mult = mods[key];
    if (typeof mult === "number" && Number.isFinite(mult) && mult !== 1) {
      breakdown[key].push({ label, mult });
    }
  }
};

export const buildModBreakdownForPlayer = (
  player: Pick<DomainPlayer, "techIds" | "domainIds">,
  weaponsFactoryCounts?: WeaponsFactoryBreakdownCounts
): ModBreakdown => {
  const breakdown = emptyModBreakdown();
  for (const techId of player.techIds) {
    const tech = techEntryById.get(techId);
    addModBreakdownEntry(breakdown, tech?.name ?? techId, tech?.mods);
  }
  for (const domainId of player.domainIds ?? []) {
    const domain = domainEntryById.get(domainId);
    addModBreakdownEntry(breakdown, domain?.name ?? domainId, domain?.mods);
  }
  if (weaponsFactoryCounts) appendWeaponsFactoryBreakdownEntries(breakdown, weaponsFactoryCounts, multiplicativeEffectForPlayer(player, "factoryDefenseContributionMult"));
  return breakdown;
};

export const visionRadiusBonusForPlayer = (
  player: Pick<DomainPlayer, "techIds" | "domainIds">
): number => {
  let bonus = 0;
  for (const techId of player.techIds) {
    const techBonus = techEntryById.get(techId)?.effects?.visionRadiusBonus;
    if (typeof techBonus === "number" && Number.isFinite(techBonus)) bonus += techBonus;
  }
  for (const domainId of player.domainIds ?? []) {
    const domainBonus = domainEntryById.get(domainId)?.effects?.visionRadiusBonus;
    if (typeof domainBonus === "number" && Number.isFinite(domainBonus)) bonus += domainBonus;
  }
  return bonus;
};

export const additiveEffectForPlayer = (
  player: Pick<DomainPlayer, "techIds" | "domainIds">,
  effectKey: string
): number => {
  let total = 0;
  for (const techId of player.techIds) {
    const value = techEntryById.get(techId)?.effects?.[effectKey];
    if (typeof value === "number" && Number.isFinite(value)) total += value;
  }
  for (const domainId of player.domainIds ?? []) {
    const value = domainEntryById.get(domainId)?.effects?.[effectKey];
    if (typeof value === "number" && Number.isFinite(value)) total += value;
  }
  return total;
};

// Resource-reveal gating (hasRevealedResourceForPlayer, revealedResourceValueForPlayer,
// revealResourceCategoryForTech, tileResourceMatchesRevealCategory) lives in
// ./tech-resource-reveal.js — re-exported here so existing importers of this
// module don't need to change their import path.
export {
  hasRevealedResourceForPlayer,
  revealedResourceValueForPlayer,
  revealResourceCategoryForTech,
  tileResourceMatchesRevealCategory
} from "./tech-resource-reveal.js";

export const multiplicativeEffectForPlayer = (
  player: { techIds: Iterable<string>; domainIds?: Iterable<string> | undefined },
  effectKey: string
): number => {
  let multiplier = 1;
  for (const techId of player.techIds) {
    const value = techEntryById.get(techId)?.effects?.[effectKey];
    if (typeof value === "number" && Number.isFinite(value) && value > 0) multiplier *= value;
  }
  for (const domainId of player.domainIds ?? []) {
    const value = domainEntryById.get(domainId)?.effects?.[effectKey];
    if (typeof value === "number" && Number.isFinite(value) && value > 0) multiplier *= value;
  }
  return multiplier;
};

/**
 * Extra vision radius for an owned SETTLED town's own +1 reveal ring
 * (runtime-town-vision.ts), on top of the unconditional +1 every town
 * already gets. Cartography's townVisionRadiusBonus is the only source
 * today; unlike visionRadiusBonusForPlayer this doesn't touch the player's
 * base radius, so it has no effect on plain (non-town) tiles.
 */
export const townVisionRadiusBonusForPlayer = (
  player: Pick<DomainPlayer, "techIds" | "domainIds">
): number => additiveEffectForPlayer(player, "townVisionRadiusBonus");

/**
 * Extra vision radius for an owned active Relay Beacon or Siege Battery
 * (runtime-outpost-vision.ts), stacked on top of Relay Beacon's flat
 * RELAY_BEACON_VISION_BONUS (config.ts) — Siege Battery otherwise has no
 * vision bonus of its own. Survey Corps's outpostVisionRadiusBonus is the
 * only source today.
 */
export const outpostVisionRadiusBonusForPlayer = (
  player: Pick<DomainPlayer, "techIds" | "domainIds">
): number => additiveEffectForPlayer(player, "outpostVisionRadiusBonus");

export const effectiveVisionRadiusForPlayer = (
  player: Pick<DomainPlayer, "mods" | "techIds" | "domainIds" | "wonderVisionRadiusBonus" | "galacticWonderVisionRadiusBonus">
): number => Math.max(1, Math.floor(VISION_RADIUS * (player.mods?.vision ?? 1)) + visionRadiusBonusForPlayer(player) + (player.wonderVisionRadiusBonus ?? 0) + (player.galacticWonderVisionRadiusBonus ?? 0));

/**
 * Effective crystal-observatory cast radius for a player, mirroring the client's
 * `ownObservatoryRange`: BASE + sum(observatoryRangeBonus) across the player's techs
 * and domains. The client menu and the sim authority must agree on this radius, otherwise
 * actions can show enabled but reject at execution (or vice versa).
 * observatoryCastRadiusBonus is intentionally omitted — no catalog entry sets it.
 */
export const observatoryCastRadiusForPlayer = (
  player: Pick<DomainPlayer, "techIds" | "domainIds">,
  baseRadius: number
): number =>
  baseRadius + additiveEffectForPlayer(player, "observatoryRangeBonus");

// AI progression-choice scoring (chooseAiTechChoiceForPlayer,
// chooseAiDomainChoiceForPlayer) lives in ./ai-progression-choice.js —
// re-exported here so existing importers of this module don't need to
// change their import path. Split out to keep this file (already over the
// repo's 500-line soft cap) from growing further — see
// scripts/check-file-line-limits.mjs.
export { chooseAiTechChoiceForPlayer, chooseAiDomainChoiceForPlayer } from "./ai-progression-choice.js";

const spendStrategicResources = (
  player: DomainPlayer,
  required: StrategicCounts
): void => {
  const next = { ...(player.strategicResources ?? {}) };
  for (const [resource, amount] of Object.entries(required) as Array<[keyof StrategicCounts, number]>) {
    if (!amount) continue;
    next[resource] = Math.max(0, (next[resource] ?? 0) - amount);
  }
  player.strategicResources = next;
};

export const chooseTechForPlayer = (
  player: DomainPlayer,
  techId: string,
  tiles: Iterable<DomainTileState>
): { ok: true } | { ok: false; reason: string } => {
  const tech = techTree.techs.find((entry) => entry.id === techId);
  if (!tech) return { ok: false, reason: "Manifest not found" };
  const monumentAlreadyBuiltReason = monumentAlreadyBuiltRejectReason(techId, player.techIds.has(techId), tiles);
  if (monumentAlreadyBuiltReason) return { ok: false, reason: monumentAlreadyBuiltReason };
  const choices = reachableTechChoices([...player.techIds]);
  if (!choices.includes(techId)) return { ok: false, reason: "requirements not met" };
  const available = player.strategicResources ?? {};
  const required = toResources(tech.cost);
  const goldCost = goldCostForTechResearch(player, tech);
  if (player.points < goldCost || !hasResources(required, available)) { return { ok: false, reason: "requirements not met" }; }
  player.points = Math.max(0, player.points - goldCost);
  spendStrategicResources(player, required);
  grantTechToPlayer(player, techId);
  return { ok: true };
};

/** Adds a tech and its immediate player-state effects; shared by paid research and the waystation TECH reward. */
export const grantTechToPlayer = (player: DomainPlayer, techId: string): void => {
  player.techIds.add(techId);
  grantAmbaricTransformerUnlockIfLinked(player, techId);
  player.techRootId = techTree.techs.find((entry) => entry.id === techId)?.rootId ?? player.techRootId ?? "rewrite-local";
  player.mods = recomputeMods(player);
};

// Re-exported so runtime.ts and other sim modules that already import this
// bridge for chooseDomainForPlayer / domainGrantedResourceSlots don't need a
// second import line. The canonical definition lives in
// @border-empires/shared (trickle-resources.ts) so the client uses the same
// type via its own shared-package import.
export type { ChosenTrickleResource };

export const domainHasResourceSubChoice = (domainId: string): boolean => {
  const domain = domainEntryById.get(domainId);
  return typeof domain?.effects?.chosenResourceSlotGrant === "number" && (domain.effects.chosenResourceSlotGrant as number) > 0;
};

/** The installed upgrade's slot grant, with the upgrade it comes from (named in the Economy panel). */
export const domainResourceSlotGrant = (
  player: Pick<DomainPlayer, "domainIds" | "chosenTrickleResource" | "afcScarcityFoodSlots">
): ResourceSlotGrant | undefined => {
  // Exchequer II's scarcity fallback (afc-installation-grants.ts) is the only source of afcScarcityFoodSlots.
  if (player.afcScarcityFoodSlots) return { kind: "UPGRADE", id: "afc-exchequer-2", supply: { FOOD: player.afcScarcityFoodSlots } };
  const chosen = player.chosenTrickleResource;
  if (chosen !== "TITANIUM" && chosen !== "UMBRITE" && chosen !== "CRYSTAL") return undefined;
  for (const domainId of player.domainIds ?? []) {
    const domain = domainEntryById.get(domainId);
    const grant = domain?.effects?.chosenResourceSlotGrant;
    if (typeof grant === "number" && grant > 0) {
      return { kind: "UPGRADE", id: domainId, supply: { [chosen]: grant } };
    }
  }
  return undefined;
};

export const domainGrantedResourceSlots = (
  player: Pick<DomainPlayer, "domainIds" | "chosenTrickleResource" | "afcScarcityFoodSlots">
): Partial<Record<SlotResource, number>> | undefined => domainResourceSlotGrant(player)?.supply;

export const chooseDomainForPlayer = (
  player: DomainPlayer,
  domainId: string,
  _tiles: Iterable<DomainTileState>,
  options?: { chosenTrickleResource?: ChosenTrickleResource }
): { ok: true } | { ok: false; reason: string } => {
  const domain = domainCatalogForPlayer(player).find((entry) => entry.id === domainId);
  if (!domain) return { ok: false, reason: "domain not found" };
  if (usesAfcSpecializations(player) && ![..._tiles].some(tile => tile.ownerId === player.id && tile.afc?.ownerId === player.id && tile.afc.status === "active")) {
    return { ok: false, reason: "An active owned AFC is required to install an upgrade." };
  }
  const ownedDomainIds = [...(player.domainIds ?? [])];
  const openChoices = openDomainChoices(ownedDomainIds, player);
  if (!openChoices.includes(domainId) || (!usesAfcSpecializations(player) && !player.techIds.has(domain.requiresTechId))) {
    return { ok: false, reason: "requirements not met" };
  }
  const available = player.strategicResources ?? {};
  const required = toResources(domain.cost);
  if (player.points < (domain.cost?.gold ?? 0) || !hasResources(required, available)) {
    return { ok: false, reason: "requirements not met" };
  }
  // Domains that ask the player to pick a resource (Clockwork Stipend) require
  // the sub-choice up front, and the choice must be one of the offered keys.
  const needsSubChoice = domainHasResourceSubChoice(domainId);
  if (needsSubChoice) {
    const picked = options?.chosenTrickleResource;
    if (!picked || !TRICKLE_RESOURCE_KEYS.includes(picked)) {
      return { ok: false, reason: "resource choice required" };
    }
  }
  player.points = Math.max(0, player.points - (domain.cost?.gold ?? 0));
  spendStrategicResources(player, required);
  if (!player.domainIds) player.domainIds = new Set<string>();
  player.domainIds.add(domainId);
  if (needsSubChoice && options?.chosenTrickleResource) {
    // Locked forever: once a resource is chosen, it does not change
    // even if another domain later offers a different option set.
    if (!player.chosenTrickleResource) player.chosenTrickleResource = options.chosenTrickleResource;
  }
  player.mods = recomputeMods(player);
  return { ok: true };
};

export const buildTechUpdatePayload = (
  player: DomainPlayer,
  tilesIterable: Iterable<DomainTileState>,
  options?: { incomePerMinute?: number }
) => {
  // Materialized once: callers pass context.tiles.values(), a one-shot Map
  // iterator, and this function needs to scan it twice (income estimate +
  // weapons factory counts below).
  const tiles = [...tilesIterable];
  const techIds = [...player.techIds];
  const domainIds = [...(player.domainIds ?? [])];
  const claimedMonumentTechIds = claimedMonumentUnlockTechIds(tiles);
  const techChoices = reachableTechChoices(techIds, claimedMonumentTechIds);
  const domainChoices = openDomainChoices(domainIds, player);
  const reachableDomainChoiceSet = new Set(reachableDomainChoices(techIds, domainIds, player));
  const available = player.strategicResources ?? {};
  const goldRequirement = manifestGoldRequirement(pricedManifestCount(player.techIds.size, player.manifestsGifted), player.wonderTechGoldDiscount ?? 0);
  const strategicResources = {
    FOOD: available.FOOD ?? 0,
    TITANIUM: available.TITANIUM ?? 0,
    CRYSTAL: available.CRYSTAL ?? 0,
    UMBRITE: available.UMBRITE ?? 0
  };
  return {
    ...afcPlayerStatePayload(player),
    afcInstallationPreviews: afcInstallationPreviews(player, tiles),
    ...(usesAfcSpecializations(player) ? { afcUpgradeInstallAllowed: afcInstallAllowed(player.id, tiles) } : {}),
    status: "completed" as const,
    techRootId: player.techRootId ?? "rewrite-local",
    currentResearch: undefined,
    techIds,
    nextChoices: techChoices,
    availableTechPicks: techChoices.length > 0 ? 1 : 0,
    mods: player.mods ?? { attack: 1, defense: 1, income: 1, vision: 1 },
    modBreakdown: buildModBreakdownForPlayer(player, weaponsFactoryCountsForPlayer(player.id, tiles)),
    incomePerMinute: options?.incomePerMinute ?? estimateIncomePerMinuteFromTiles(player.id, tiles),
    missions: [],
    gold: player.points,
    manifestsGifted: player.manifestsGifted ?? 0,
    manifestGoldDiscount: player.wonderTechGoldDiscount ?? 0,
    strategicResources,
    techCatalog: techTree.techs.map((tech) => ({
      id: tech.id,
      tier: tech.tier,
      name: tech.name,
      description: tech.description,
      ...(typeof tech.researchTimeSeconds === "number" ? { researchTimeSeconds: tech.researchTimeSeconds } : {}),
      ...techCatalogIdentityMetadata(tech),
      ...(tech.effects ? { effects: tech.effects } : {}),
      mods: tech.mods ?? {},
      requirements: {
        ...goldRequirement,
        resources: toResources(tech.cost),
        canResearch: techChoices.includes(tech.id) && player.points >= goldRequirement.gold && hasResources(toResources(tech.cost), available)
      },
      // Lets the client show "already built" on a claimed monument's unlock tech (monument-uniqueness.ts) instead of a generic locked state.
      ...(!player.techIds.has(tech.id) && claimedMonumentTechIds.has(tech.id)
        ? { lockedReason: "monument already built this Sector Contest" }
        : {}),
      ...(tech.grantsPowerup ? { grantsPowerup: tech.grantsPowerup } : {})
    })),
    domainIds,
    ...(player.afcUpgradeRuleset ? { afcUpgradeRuleset: player.afcUpgradeRuleset } : {}),
    domainChoices,
    domainCatalog: domainCatalogForPlayer(player).map((domain) => ({
      id: domain.id,
      tier: domain.tier,
      name: domain.name,
      description: domain.description,
      requiresTechId: domain.requiresTechId,
      ...(domain.branch ? { branch: domain.branch, mechanicalSummary: domain.mechanicalSummary, category: domain.category } : {}),
      ...(domain.effects ? { effects: domain.effects } : {}),
      mods: domain.mods ?? {},
      requirements: {
        gold: domain.cost?.gold ?? 0,
        resources: toResources(domain.cost),
        canResearch: reachableDomainChoiceSet.has(domain.id) && player.points >= (domain.cost?.gold ?? 0) && hasResources(toResources(domain.cost), available)
      }
    })),
    // No revealCapacity/activeRevealTargets: this builder can't see the runtime's reveal set, and sending 0/[] made every
    // commission tell the client its reveal was used up. REVEAL_EMPIRE_UPDATE owns both; a client keeps what it has.
    // Echo the player's locked sub-choice (Clockwork Stipend) so the client
    // can render "Clockwork Stipend (TITANIUM)" after a reconnect and skip the
    // pick modal when the player tries to re-confirm an already-locked
    // domain. Field is omitted when the player has never picked.
    ...(player.chosenTrickleResource ? { chosenTrickleResource: player.chosenTrickleResource } : {})
  };
};

export const buildDomainUpdatePayload = (
  player: DomainPlayer,
  tiles: Iterable<DomainTileState>,
  options?: { incomePerMinute?: number }
) => {
  const techPayload = buildTechUpdatePayload(player, tiles, options);
  return {
    ...afcPlayerStatePayload(player),
    ...(typeof techPayload.afcUpgradeInstallAllowed === "boolean" ? { afcUpgradeInstallAllowed: techPayload.afcUpgradeInstallAllowed } : {}),
    afcInstallationPreviews: techPayload.afcInstallationPreviews,
    domainIds: techPayload.domainIds,
    ...(player.afcUpgradeRuleset ? { afcUpgradeRuleset: player.afcUpgradeRuleset } : {}),
    domainChoices: techPayload.domainChoices,
    domainCatalog: techPayload.domainCatalog,
    mods: techPayload.mods,
    modBreakdown: techPayload.modBreakdown,
    incomePerMinute: techPayload.incomePerMinute,
    missions: techPayload.missions,
    gold: techPayload.gold,
    strategicResources: techPayload.strategicResources,
    ...(player.chosenTrickleResource ? { chosenTrickleResource: player.chosenTrickleResource } : {})
  };
};
