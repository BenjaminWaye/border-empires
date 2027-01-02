import { AFC_MOMENTUM_ATTACK_PER_STACK, afcMomentumStacks, fortPerimeterSourceVariant, isCaptureHoldActive, isTownBesieged, regimentWallsModifier, requiredMusterForFort, salvageArmsMultiplier } from "@border-empires/shared";
import { flankAt, regimentBattlePreview, type RegimentBattlePreview } from "./attack-preview-regiment-battle.js";
import { previewSuperTileCentre } from "./attack-preview-super-tile.js";
import type { AfcCombatFacts, RelicCombatFacts } from "@border-empires/sim-protocol";
import {
  FRONTIER_ATTACK_MUSTER_COST,
  REGIMENT_FLANK_MULT,
  buildFrontierCombatPreview,
  defendingFortVariant,
  isFortDefending,
  scanOutpostMult,
  terrainCombatModifiersFromFacts,
  type TerrainCombatFacts,
  warIndustryEdge,
  TITANIUM_WEAPONS_FACTORY_ATTACK_MULT_PER_BUILDING,
  TITANIUM_WEAPONS_FACTORY_DEFENSE_MULT_PER_BUILDING,
  UMBRITE_WEAPONS_FACTORY_ATTACK_MULT_PER_BUILDING,
  UMBRITE_WEAPONS_FACTORY_DEFENSE_MULT_PER_BUILDING,
  WEAPONS_WORKSHOP_ATTACK_MULT_PER_BUILDING,
  WEAPONS_WORKSHOP_DEFENSE_MULT_PER_BUILDING,
  type FortVariant,
  type OutpostAuraTileFacts
} from "@border-empires/shared";
import { resolveFrontierCombatMultipliers } from "@border-empires/game-domain";
import type { PlayerSubscriptionDock } from "@border-empires/sim-protocol";

import { isFrontierAdjacent } from "../../../simulation/src/frontier-adjacency/frontier-adjacency.js";
import { weaponsFactoryCountsForPlayer } from "../../../simulation/src/tech-domain-bridge/weapons-factory-mod-breakdown.js";

type PreviewTile = {
  x: number;
  y: number;
  terrain?: string | undefined;
  ownerId?: string | undefined;
  ownershipState?: string | undefined;
  dockId?: string | undefined;
  townType?: string | undefined;
  economicStructureJson?: string | undefined;
  siegeBatteryJson?: string | undefined;
  fortJson?: string | undefined;
  musterJson?: string | undefined;
  afcJson?: string | undefined;
  naturalWonderJson?: string | undefined;
  breachShockUntil?: number | undefined;
  captureHoldUntil?: number | undefined;
};

const previewTileKey = (x: number, y: number): string => `${x},${y}`;

type PreviewTileWithAura = PreviewTile & OutpostAuraTileFacts & {
  fort?: { attackCommitmentMult?: number; wardEnabled?: boolean; wardRechargesAt?: number; ownerId?: string | undefined; status?: string | undefined; variant?: FortVariant | undefined; upgradingFrom?: FortVariant | undefined } | undefined;
};

const parseStructureJson = <T>(json: string | undefined): T | undefined => {
  if (!json) return undefined;
  try {
    return JSON.parse(json) as T;
  } catch {
    return undefined;
  }
};

// Builds a single tile map keyed by "x,y" that also carries each tile's
// JSON-decoded outpost structures. Parsing happens once per preview, not
// once per scan-cell, so the 5x5 aura sweep does only Map.get() work.
export const buildPreviewTileMap = (tiles: PreviewTile[]): Map<string, PreviewTileWithAura> => {
  const map = new Map<string, PreviewTileWithAura>();
  for (const tile of tiles) {
    const siegeBattery = parseStructureJson<{ ownerId?: string; status?: string }>(tile.siegeBatteryJson);
    const economicStructure = parseStructureJson<{ ownerId?: string; type?: string; status?: string }>(tile.economicStructureJson);
    const fort = parseStructureJson<{ ownerId?: string; status?: string; variant?: FortVariant; upgradingFrom?: FortVariant; attackCommitmentMult?: number; wardEnabled?: boolean; wardRechargesAt?: number }>(tile.fortJson);
    map.set(previewTileKey(tile.x, tile.y), {
      ...tile,
      ...(siegeBattery ? { siegeBattery } : {}),
      ...(economicStructure ? { economicStructure } : {}),
      ...(fort ? { fort } : {})
    });
  }
  return map;
};

/** A crossing lands on the linked dock or beside it (shared dock-landing); the sim checks that the ground there is coast. */
const previewDockLink = (fromX: number, fromY: number, toX: number, toY: number, docks: PlayerSubscriptionDock[] | undefined): boolean => {
  if (!docks) return false;
  const dockById = new Map(docks.map((d) => [d.dockId, d] as const));
  const dockByTileKey = new Map(docks.map((d) => [d.tileKey, d] as const));
  const fromDock = dockByTileKey.get(`${fromX},${fromY}`);
  if (!fromDock) return false;
  const linkedDockIds = fromDock.connectedDockIds?.length ? fromDock.connectedDockIds : fromDock.pairedDockId ? [fromDock.pairedDockId] : [];
  return linkedDockIds.some((linkedId) => {
    const [x, y] = (dockById.get(linkedId)?.tileKey ?? "").split(",").map(Number);
    return x !== undefined && y !== undefined && ((x === toX && y === toY) || isFrontierAdjacent(x, y, toX, toY));
  });
};

export const attackPreviewResult = async (
  playerId: string,
  tiles: PreviewTile[] | undefined,
  docks: PlayerSubscriptionDock[] | undefined,
  message: { fromX: number; fromY: number; toX: number; toY: number; requestId?: string | undefined; march?: boolean | undefined } & TerrainCombatFacts,
  attackerTechIds?: readonly string[],
  attackerDomainIds?: readonly string[],
  getPlayerTechDomainIds?: (playerId: string) => Promise<{ techIds: readonly string[]; domainIds: readonly string[] } | undefined>,
  getPlayerFactoryCounts?: (playerId: string) => Promise<{ titanium: number; umbrite: number } | undefined>,
  getAfcCombatFacts?: (playerId: string) => Promise<AfcCombatFacts | undefined>,
  getRelicCombatFacts?: (playerId: string) => Promise<RelicCombatFacts | undefined>
): Promise<Record<string, unknown>> => {
  const from = { x: message.fromX, y: message.fromY };
  const to = { x: message.toX, y: message.toY };
  const responseBase = { type: "ATTACK_PREVIEW_RESULT", from, to, ...(message.requestId ? { requestId: message.requestId } : {}) };
  if (!tiles) {
    return { ...responseBase, valid: false, reason: "preview unavailable" };
  }
  const tileMap = buildPreviewTileMap(tiles);
  const origin = tileMap.get(previewTileKey(from.x, from.y));
  const clickedTarget = tileMap.get(previewTileKey(to.x, to.y));
  if (!origin || origin.ownerId !== playerId) {
    return { ...responseBase, valid: false, reason: "origin not owned" };
  }
  if (!clickedTarget) {
    return { ...responseBase, valid: false, reason: "target not visible" };
  }
  // Like the sim, an attack on any tile of an AFC/relic site fights the centre; adjacency stays with the tile aimed at.
  const target = previewSuperTileCentre(tileMap, clickedTarget);
  if (!target.ownerId || target.ownerId === playerId) {
    return { ...responseBase, valid: false, reason: "target not hostile" };
  }
  // A March To preview scores a target the flag will march to, not one it borders.
  if (!message.march && !isFrontierAdjacent(from.x, from.y, to.x, to.y) && !previewDockLink(from.x, from.y, to.x, to.y, docks)) {
    return { ...responseBase, valid: false, reason: "target not adjacent" };
  }
  const attackerOutpostMult = scanOutpostMult(playerId, to.x, to.y, (x: number, y: number) => tileMap.get(previewTileKey(x, y)));
  const defenderPlayerData = target.ownerId && getPlayerTechDomainIds ? await getPlayerTechDomainIds(target.ownerId) : undefined;
  const techModifiers = attackerTechIds
    ? resolveFrontierCombatMultipliers(
        attackerTechIds,
        attackerDomainIds,
        defenderPlayerData?.techIds,
        defenderPlayerData?.domainIds,
      )
    : undefined;
  // Weapons Workshop count only ever needs to look at the previewing
  // player's own tiles (attacker) or the target's tiles the attacker can
  // currently see (defender) — it isn't used for a "missing building"
  // penalty, so a subscription-scoped scan is fine here.
  const ownedWeaponsWorkshopCount = (ownerId: string): number => {
    let count = 0;
    for (const tile of tileMap.values()) {
      if (tile.ownerId === ownerId && tile.economicStructure?.status === "active" && tile.economicStructure.type === "WEAPONS_WORKSHOP") count += 1;
    }
    return count;
  };
  // Titanium/Umbrite Weapons Factory counts drive the "missing war
  // industry" +100% vulnerability penalty, so they must be authoritative
  // regardless of the attacker's current vision of the target — otherwise
  // breaking an alliance (which immediately drops shared ally vision) makes
  // the preview claim the target is missing factories it actually has, even
  // though the real combat resolver (runtime-weapons-factory-mults.ts) uses
  // the vision-independent owned-structure index and gets it right. Use the
  // target's own subscription snapshot (like getPlayerTechDomainIds above)
  // instead of scanning the attacker's vision-limited tileMap.
  const attackerFactoryCounts = (getPlayerFactoryCounts ? await getPlayerFactoryCounts(playerId) : undefined)
    ?? weaponsFactoryCountsForPlayer(playerId, tileMap.values());
  const defenderFactoryCounts = target.ownerId
    ? (getPlayerFactoryCounts ? await getPlayerFactoryCounts(target.ownerId) : undefined)
      ?? weaponsFactoryCountsForPlayer(target.ownerId, tileMap.values())
    : { titanium: 0, umbrite: 0 };
  const [attackerFacts, defenderFacts] = await Promise.all([getAfcCombatFacts?.(playerId), getAfcCombatFacts?.(target.ownerId)]);
  const [attackerRelics, defenderRelics] = await Promise.all([getRelicCombatFacts?.(playerId), getRelicCombatFacts?.(target.ownerId)]);
  const attackerEquivalent = attackerFacts?.factoryEquivalents ?? attackerFactoryCounts;
  const defenderEquivalent = defenderFacts?.factoryEquivalents ?? defenderFactoryCounts;
  const defenseContribution = defenderPlayerData?.domainIds.includes("afc-bastion-3") ? 2 : 1;
  const attackerPresence = { titanium: attackerFactoryCounts.titanium > 0, umbrite: attackerFactoryCounts.umbrite > 0 };
  const defenderPresence = { titanium: defenderFactoryCounts.titanium > 0, umbrite: defenderFactoryCounts.umbrite > 0 };
  const attackEdge = warIndustryEdge("Target", attackerPresence, defenderPresence);
  const defenseEdge = warIndustryEdge("Attacker", defenderPresence, attackerPresence);
  const factoryModifiers = {
    weaponsWorkshopAttackMult: 1 + ownedWeaponsWorkshopCount(playerId) * WEAPONS_WORKSHOP_ATTACK_MULT_PER_BUILDING,
    weaponsWorkshopDefenseMult: 1 + (target.ownerId ? ownedWeaponsWorkshopCount(target.ownerId) : 0) * WEAPONS_WORKSHOP_DEFENSE_MULT_PER_BUILDING,
    titaniumWeaponsFactoryAttackMult: 1 + attackerEquivalent.titanium * TITANIUM_WEAPONS_FACTORY_ATTACK_MULT_PER_BUILDING,
    titaniumWeaponsFactoryDefenseMult: 1 + defenderEquivalent.titanium * TITANIUM_WEAPONS_FACTORY_DEFENSE_MULT_PER_BUILDING * defenseContribution,
    umbriteWeaponsFactoryAttackMult: 1 + attackerEquivalent.umbrite * UMBRITE_WEAPONS_FACTORY_ATTACK_MULT_PER_BUILDING,
    umbriteWeaponsFactoryDefenseMult: 1 + defenderEquivalent.umbrite * UMBRITE_WEAPONS_FACTORY_DEFENSE_MULT_PER_BUILDING * defenseContribution,
    salvageArmsAttackMult: salvageArmsMultiplier(salvageCount(attackerFactoryCounts)),
    salvageArmsDefenseMult: salvageArmsMultiplier(salvageCount(defenderFactoryCounts)),
    noWarIndustryVulnerabilityMult: attackEdge.mult,
    noWarIndustryVulnerabilityLabel: attackEdge.label,
    noWarIndustryDefenseVulnerabilityMult: defenseEdge.mult,
    noWarIndustryDefenseVulnerabilityLabel: defenseEdge.label
  };
  // Mirrors the sim's targetHasActiveFortFor: a held (just-captured) fort grants nothing.
  const targetHasActiveFort = Boolean(target.fort && isFortDefending(target.fort) && target.fort.ownerId === target.ownerId && !isCaptureHoldActive(target, Date.now()));
  const flag = parseStructureJson<{ momentum?: { stacks: number; decayAt: number } }>(origin.musterJson);
  const momentum = attackerDomainIds?.includes("afc-vanguard-3") ? 1 + afcMomentumStacks(flag?.momentum, Date.now()) * AFC_MOMENTUM_ATTACK_PER_STACK : 1;
  const citadel = targetHasActiveFort && target.townType && defenderPlayerData?.domainIds.includes("afc-bastion-1") ? 1.25 : 1;
  const wardReady = defenderFacts?.targetFortWardReady ?? Boolean(targetHasActiveFort && target.fort?.wardEnabled && (target.fort.wardRechargesAt ?? 0) <= Date.now());
  const fort = targetHasActiveFort ? defendingFortVariant(target.fort) : undefined;
  const requiredMuster = Math.max(1, Math.ceil(requiredMusterForFort(fort) * (fort ? (target.fort?.attackCommitmentMult ?? 1) * (attackerDomainIds?.includes("afc-vanguard-4") ? 0.5 : 1) : 1)));
  // The sim lists defenders on frontier land only when a flag of regiments holds the tile (isFlagHeldFrontierTile).
  const heldByFlag = target.ownershipState === "FRONTIER" && defenderFacts?.targetRegimentDefenders !== undefined;
  const flanked = flankAt(from, target, attackerFacts?.regimentFlags);
  const preview = buildFrontierCombatPreview(
    {
      ...target,
      heldByFlag,
      fortVariant: targetHasActiveFort ? defendingFortVariant(target.fort) : undefined,
      // Mirrors the sim's targetFortPerimeterVariantFor (held forts project nothing).
      fortPerimeterVariant: target.ownershipState === "SETTLED"
        ? fortPerimeterSourceVariant(target.ownerId, target.x, target.y, (x, y) => tileMap.get(previewTileKey(x, y)), Date.now(), (x, y) => {
            const fortTile = tileMap.get(previewTileKey(x, y));
            return Boolean(fortTile) && !isCaptureHoldActive(fortTile!, Date.now());
          })
        : undefined,
      // Siege: the sim answers from its full tile map and alliances. The fallback only
      // counts the requester's own land as rival: the gateway can't see the defender's allies.
      townBesieged: Boolean(target.townType) && (defenderFacts?.targetTownBesieged ?? isTownBesieged(target, (x, y) => tileMap.get(previewTileKey(x, y)), (id) => id === playerId))
    },
    {
      attackerOutpostMult,
      relicAttackMult: attackerRelics?.attackMultiplier,
      relicDefenseMult: defenderRelics?.defenseMultiplier,
      dockAttackMult: origin.dockId ? attackerRelics?.dockAttackMultiplier : undefined,
      defenderOwnerId: target.ownerId,
      ...factoryModifiers,
      // Always pass nowMs, same as the sim's resolveAttackCombat: the
      // capture-hold window is time-based, and breach shock is already gated
      // at its source (the sim only stamps breachShockUntil when enabled).
      ...(techModifiers ?? {}),
      attackerStatMult: (techModifiers?.attackerStatMult ?? 1) * momentum,
      defenderStatMult: (techModifiers?.defenderStatMult ?? 1) * citadel, nowMs: Date.now(),
      // Hills defense / river crossing, from the client's own worldgen (the
      // gateway can't build terrain; terrain-combat.ts). A March To preview
      // can't know which tile the flag's final hop launches from, so its
      // river term is unknown and left out -- the sim may still roll one.
      // An older client sends no facts at all; its preview omits both terms.
      ...terrainCombatModifiersFromFacts({ hillsDefense: message.hillsDefense, riverCrossing: message.riverCrossing && !message.march }),
      flankAttackMult: flanked ? REGIMENT_FLANK_MULT : undefined,
      ...regimentWallsModifier(defenderFacts?.regimentsOn === true, playerId, target.ownerId)
    }
  );
  return {
    ...responseBase,
    valid: true,
    winChance: wardReady ? 0 : preview.winChance,
    fortWardReady: wardReady,
    requiredMuster,
    atkEff: preview.atkEff,
    defEff: preview.defEff,
    defMult: preview.defMult,
    atkMult: preview.atkMult,
    attacker: preview.attacker,
    defender: preview.defender,
    ...withRegimentBattle(regimentBattlePreview({ defenders: defenderFacts?.targetRegimentDefenders, bonuses: defenderFacts?.targetRegimentBonuses, launch: from, flags: attackerFacts?.regimentFlags, flanked, floor: heldByFlag ? FRONTIER_ATTACK_MUSTER_COST : requiredMuster, garrisoned: !heldByFlag, targetHasActiveFort, atkEff: preview.atkEff, defEff: preview.defEff }))
  };
};

// The sim lists defenders only while regiments are on (afc-player-combat-facts.ts), so no switch is read here.
const withRegimentBattle = (battle: RegimentBattlePreview | undefined): { regimentBattle?: RegimentBattlePreview } => (battle ? { regimentBattle: battle } : {});

type SnapshotLookup = (playerId: string) => {
  tiles?: PreviewTile[];
  player?: {
    techIds: readonly string[];
    domainIds: readonly string[];
    weaponsFactoryCounts?: { titanium: number; umbrite: number; salvage?: number };
  };
} | undefined;

export type PlayerCombatSummaryLookup = (playerId: string, target?: { x: number; y: number }) => Promise<{
  afcCombatFacts?: AfcCombatFacts;
  relicCombatFacts?: RelicCombatFacts;
  techIds: readonly string[];
  domainIds: readonly string[];
  weaponsFactoryCounts: { titanium: number; umbrite: number };
} | undefined>;

// makeGetPlayerTechDomainIds and makeGetPlayerFactoryCounts each
// independently fall back to this lookup for the same player when they
// have no cached snapshot (e.g. they're offline), so a single attack
// preview against such a player would otherwise fire the same
// GetPlayerCombatSummary RPC twice (once per factory). Callers should wrap
// the raw lookup with this per-request, so both factories share one call.
export const memoizePlayerCombatSummaryLookup = (getPlayerCombatSummary: PlayerCombatSummaryLookup): PlayerCombatSummaryLookup => {
  const cache = new Map<string, ReturnType<PlayerCombatSummaryLookup>>();
  return (pid: string) => {
    const cached = cache.get(pid);
    if (cached) return cached;
    const result = getPlayerCombatSummary(pid);
    cache.set(pid, result);
    return result;
  };
};

// Shared by both factories below so a GetPlayerCombatSummary RPC failure
// (e.g. simulation unreachable) degrades the preview to its pre-fallback
// behavior instead of rejecting the whole request.
const safeGetPlayerCombatSummary = async (getPlayerCombatSummary: PlayerCombatSummaryLookup | undefined, pid: string) => {
  try {
    return await getPlayerCombatSummary?.(pid);
  } catch (error) {
    console.warn(`[attack-preview] GetPlayerCombatSummary fallback failed for ${pid}:`, error instanceof Error ? error.message : error);
    return undefined;
  }
};

// Both callbacks below look a player up by their OWN subscription snapshot
// rather than reusing the requester's tileMap, so tech/factory data stays
// authoritative even when the requester's current vision doesn't cover the
// looked-up player's territory (e.g. an ex-ally whose shared vision just
// retreated — see attackPreviewResult's defenderFactoryCounts doc comment).
//
// A player has no cached subscription snapshot at all while they're
// offline (playerSubscriptions evicts it on socket disconnect), so both
// factories fall back to getPlayerCombatSummary — a lightweight
// GetPlayerCombatSummary RPC to the simulation (see
// player-combat-summary-snapshot.ts) — instead of returning undefined,
// which used to make attackPreviewResult fall back further to scanning the
// REQUESTER's vision-limited tileMap. That reproduced the same false
// "missing weapons factory" bonus PR #1745 fixed for the ex-ally case,
// just triggered by "target is offline" instead.
export const makeGetPlayerTechDomainIds = (snapshotForPlayer: SnapshotLookup, getPlayerCombatSummary?: PlayerCombatSummaryLookup) => async (pid: string) => {
  const ps = snapshotForPlayer(pid);
  if (ps?.player) return { techIds: ps.player.techIds, domainIds: ps.player.domainIds };
  return safeGetPlayerCombatSummary(getPlayerCombatSummary, pid);
};

// player.weaponsFactoryCounts is already computed once per snapshot build
// from the runtime's full (not vision-filtered) tile set — see
// player-snapshot.ts's weaponsFactoryCounts — so this is an O(1) field read,
// not a re-scan. Falls back to scanning ps.tiles for older/partial
// snapshots that predate this field (e.g. in tests), then to
// getPlayerCombatSummary (see doc comment above) when there is no cached
// snapshot for the player at all.
export const makeGetPlayerFactoryCounts = (snapshotForPlayer: SnapshotLookup, getPlayerCombatSummary?: PlayerCombatSummaryLookup) => async (pid: string) => {
  const ps = snapshotForPlayer(pid);
  if (ps?.player?.weaponsFactoryCounts) return ps.player.weaponsFactoryCounts;
  if (ps?.tiles) return weaponsFactoryCountsForPlayer(pid, buildPreviewTileMap(ps.tiles).values());
  const combatSummary = await safeGetPlayerCombatSummary(getPlayerCombatSummary, pid);
  return combatSummary?.weaponsFactoryCounts;
};

// Assembles the ATTACK_PREVIEW response for the gateway's message handler:
// wires up the (memoized, so the two factories above share one
// GetPlayerCombatSummary call per target) combat-summary fallback and calls
// attackPreviewResult. Extracted so the handler itself stays a one-liner.
export const buildAttackPreviewResponse = (
  playerId: string,
  previewSnapshot: {
    tiles?: PreviewTile[];
    docks?: PlayerSubscriptionDock[];
    player?: { techIds: readonly string[]; domainIds: readonly string[] };
  } | undefined,
  snapshotForPlayer: SnapshotLookup,
  getPlayerCombatSummaryRaw: PlayerCombatSummaryLookup,
  message: { fromX: number; fromY: number; toX: number; toY: number; requestId?: string | undefined; march?: boolean | undefined } & TerrainCombatFacts
): Promise<Record<string, unknown>> => {
  const getPlayerCombatSummary = memoizePlayerCombatSummaryLookup(id => getPlayerCombatSummaryRaw(id, { x: message.toX, y: message.toY }));
  return attackPreviewResult(
    playerId,
    previewSnapshot?.tiles,
    previewSnapshot?.docks,
    message,
    previewSnapshot?.player?.techIds,
    previewSnapshot?.player?.domainIds,
    makeGetPlayerTechDomainIds(snapshotForPlayer, getPlayerCombatSummary),
    makeGetPlayerFactoryCounts(snapshotForPlayer, getPlayerCombatSummary),
    async id => (await safeGetPlayerCombatSummary(getPlayerCombatSummary, id))?.afcCombatFacts,
    async id => (await safeGetPlayerCombatSummary(getPlayerCombatSummary, id))?.relicCombatFacts
  );
};

/** Salvage sites with loads (player snapshot); older snapshots and the combat-summary RPC omit it. */
const salvageCount = (counts: { titanium: number; umbrite: number; salvage?: number }): number => counts.salvage ?? 0;
