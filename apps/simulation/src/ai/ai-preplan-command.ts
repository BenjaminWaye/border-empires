import type { CommandEnvelope } from "@border-empires/sim-protocol";
import type { DomainStrategicResourceKey } from "@border-empires/game-domain";
import { nextTownGrowthUpgrade, type SlotResource, type ChosenTrickleResource, type PopulationTier, type Terrain } from "@border-empires/shared";

import { createAutomationCommand } from "./automation-command-factory.js";
import type {
  AutomationPlannerDiagnostic,
  AutomationPreplanProgressState,
  AutomationPreplanReason,
  AutomationSessionPrefix
} from "./automation-command-planner.js";
import { economyWeak, foodCoverageLow } from "./ai-economic-heuristics.js";
import { chooseAiRegimentTrain, type AiRegimentTrainInput } from "./ai-regiment-train-planner.js";
import { chooseAiRegimentSend } from "./ai-regiment-send-planner.js";
import type { DecisionCooldownMap } from "./ai-rejection-cooldown.js";
import { chooseAiDomainChoiceForPlayer, chooseAiTechChoiceForPlayer } from "../tech-domain-bridge/tech-domain-bridge.js";

type StrategicResourceKey = DomainStrategicResourceKey;
type AutomationPreplanTile = {
  afc?: { ownerId?: string; status?: string } | undefined;
  x: number;
  y: number;
  ownershipState?: string | undefined;
  terrain: Terrain;
  town?: { populationTier?: PopulationTier | undefined; population?: number | undefined } | null | undefined;
  dockId?: string | undefined;
  resource?: string | undefined;
};

// Mirrors the manual "Upgrade Town to City / Great City / Monumental City"
// action a human player can click (client-tile-action-logic.ts's
// townGrowthActionForUpgrade) — without this, AI towns keep growing
// population forever but never actually reach the CITY/GREAT_CITY/METROPOLIS
// tier, missing out on the population income multiplier (townPopulationMultiplier
// in player-update-economy.ts) that tier unlocks.
// Use synced slot totals so rejected upgrades cannot starve research.
const chooseAiTownTierUpgrade = (
  ownedTiles: readonly AutomationPreplanTile[],
  points: number,
  freeFoodSlots?: number
): { x: number; y: number } | undefined => {
  for (const tile of ownedTiles) {
    if (tile.ownershipState !== "SETTLED") continue;
    const town = tile.town;
    if (!town?.populationTier || typeof town.population !== "number") continue;
    const upgrade = nextTownGrowthUpgrade(town.populationTier, town.population);
    if (!upgrade?.available) continue;
    if (points < upgrade.goldCost) continue;
    if (freeFoodSlots !== undefined && freeFoodSlots < 1) continue;
    return { x: tile.x, y: tile.y };
  }
  return undefined;
};

export type AutomationPreplanInput<TTile extends AutomationPreplanTile> = {
  playerId: string;
  points: number;
  manpower?: number;
  slotSupplyByResource?: Partial<Record<SlotResource, number>>;
  slotDemandByResource?: Partial<Record<SlotResource, number>>;
  techIds?: readonly string[];
  manifestsGifted?: number;
  domainIds?: readonly string[];
  afcUpgradeRuleset?: "afc-v1";
  strategicResources?: Partial<Record<StrategicResourceKey, number>>;
  settledTileCount?: number;
  townCount?: number;
  incomePerMinute?: number;
  hasActiveLock: boolean;
  ownedTiles: readonly TTile[];
  // Pre-filtered SETTLED-with-town subset of ownedTiles (typically tens of
  // tiles vs. thousands for a large empire), sourced from the incrementally
  // maintained PlayerRuntimeSummary.ownedTownTierByTile map. Callers that
  // can't cheaply provide this fall back to scanning ownedTiles below.
  townTiles?: readonly TTile[];
  clientSeq: number;
  issuedAt: number;
  sessionPrefix: AutomationSessionPrefix;
  // Rejection cooldowns from the main utility policy (ai-rejection-cooldown.ts).
  // UPGRADE_TOWN_TIER rides the same map: when a previous attempt was rejected
  // (e.g. INSUFFICIENT_SLOT — no free FOOD slot for the upgrade), this holds
  // the upgrade attempt back for REJECTION_COOLDOWN_MS so chooseAiTownTierUpgrade
  // doesn't re-propose the exact same doomed command every tick and starve
  // tech/domain/the main planner in the process.
  decisionCooldowns?: DecisionCooldownMap;
  // Regiment training and sending (ai-regiment-train-planner.ts, ai-regiment-send-planner.ts); the worker path only.
  regimentTrain?: AiRegimentTrainInput;
};

const createDiagnostic = (
  playerId: string,
  sessionPrefix: AutomationSessionPrefix,
  overrides: Partial<AutomationPlannerDiagnostic> = {}
): AutomationPlannerDiagnostic => ({
  playerId,
  sessionPrefix,
  frontierEnemyTargetCount: 0,
  frontierNeutralTargetCount: 0,
  canAttack: false,
  canExpand: false,
  ...overrides
});

const summarizeDeferReason = (options: {
  techChoiceAffordable: boolean;
  domainChoiceAffordable: boolean;
  hasAnyProgressionChoice: boolean;
}): AutomationPreplanReason => {
  if (!options.hasAnyProgressionChoice) return "defer_no_reachable_progression";
  if (!options.techChoiceAffordable && !options.domainChoiceAffordable) {
    return "defer_unaffordable_progression";
  }
  return "defer_to_main_planner";
};

const summarizeProgressState = (options: {
  hasAnyProgressionChoice: boolean;
  techChoiceAffordable: boolean;
  domainChoiceAffordable: boolean;
  hasTechChoice: boolean;
  hasDomainChoice: boolean;
}): AutomationPreplanProgressState => {
  if (!options.hasAnyProgressionChoice) return "no_reachable_progression";
  if (options.techChoiceAffordable && options.domainChoiceAffordable) return "tech_and_domain_affordable";
  if (options.techChoiceAffordable) return "tech_affordable";
  if (options.domainChoiceAffordable) return "domain_affordable";
  if (options.hasTechChoice && options.hasDomainChoice) return "tech_and_domain_unaffordable";
  if (options.hasTechChoice) return "tech_unaffordable";
  return "domain_unaffordable";
};

export const chooseAutomationPreplanCommand = <TTile extends AutomationPreplanTile>(
  input: AutomationPreplanInput<TTile>
): { command?: CommandEnvelope; diagnostic: AutomationPlannerDiagnostic } => {
  if (input.sessionPrefix !== "ai-runtime") {
    return { diagnostic: createDiagnostic(input.playerId, input.sessionPrefix) };
  }

  const settledTileCount = input.settledTileCount ?? 0;
  const townCount = input.townCount ?? 0;
  const foodSlots = input.slotSupplyByResource && input.slotDemandByResource ? { supply: input.slotSupplyByResource.FOOD ?? 0, demand: input.slotDemandByResource.FOOD ?? 0 } : undefined;
  const needsFood = foodCoverageLow(input.strategicResources, townCount, foodSlots);
  const needsEconomy = economyWeak(input.manpower ?? 0, settledTileCount);

  if (!needsFood && townCount > 0 && !input.decisionCooldowns?.UPGRADE_TOWN_TIER) {
    const townTierUpgrade = chooseAiTownTierUpgrade(input.townTiles ?? input.ownedTiles, input.points, foodSlots ? foodSlots.supply - foodSlots.demand : undefined);
    if (townTierUpgrade) {
      return {
        command: createAutomationCommand(
          input.sessionPrefix,
          input.playerId,
          input.clientSeq,
          input.issuedAt,
          "UPGRADE_TOWN_TIER",
          { x: townTierUpgrade.x, y: townTierUpgrade.y }
        ),
        diagnostic: createDiagnostic(input.playerId, input.sessionPrefix, {
          preplanNeedsEconomy: needsEconomy,
          preplanNeedsFood: needsFood,
          preplanReason: "upgrade_town_tier"
        })
      };
    }
  }

  const techChoice = chooseAiTechChoiceForPlayer(
    {
      id: input.playerId,
      points: input.points,
      techIds: input.techIds ?? [],
      ...(input.manifestsGifted ? { manifestsGifted: input.manifestsGifted } : {}),
      domainIds: input.domainIds ?? [],
      ...(input.afcUpgradeRuleset ? { afcUpgradeRuleset: input.afcUpgradeRuleset } : {}),
      strategicResources: input.strategicResources ?? {}
    },
    input.ownedTiles
  );
  const canInstall = input.afcUpgradeRuleset !== "afc-v1" || input.ownedTiles.some(tile => tile.afc?.ownerId === input.playerId && tile.afc.status === "active");
  const domainChoice = canInstall ? chooseAiDomainChoiceForPlayer(
    {
      id: input.playerId,
      points: input.points,
      techIds: input.techIds ?? [],
      domainIds: input.domainIds ?? [],
      ...(input.afcUpgradeRuleset ? { afcUpgradeRuleset: input.afcUpgradeRuleset } : {}),
      strategicResources: input.strategicResources ?? {},
      settledTileCount
    },
    input.ownedTiles
  ) : undefined;
  const techChoiceAffordable = techChoice?.affordable === true;
  const domainChoiceAffordable = domainChoice?.affordable === true;
  const hasAnyProgressionChoice = techChoice !== undefined || domainChoice !== undefined;
  const progressState = summarizeProgressState({
    hasAnyProgressionChoice,
    techChoiceAffordable,
    domainChoiceAffordable,
    hasTechChoice: techChoice !== undefined,
    hasDomainChoice: domainChoice !== undefined
  });
  const diagnosticBase = {
    preplanNeedsEconomy: needsEconomy,
    preplanNeedsFood: needsFood,
    preplanTechChoiceAffordable: techChoiceAffordable,
    preplanDomainChoiceAffordable: domainChoiceAffordable,
    preplanProgressState: progressState
  } satisfies Partial<AutomationPlannerDiagnostic>;

  const progressionChoice =
    techChoice?.affordable && domainChoice?.affordable
      ? (domainChoice.score > techChoice.score ? { type: "CHOOSE_DOMAIN" as const, id: domainChoice.id } : { type: "CHOOSE_TECH" as const, id: techChoice.id })
      : techChoice?.affordable
        ? { type: "CHOOSE_TECH" as const, id: techChoice.id }
        : domainChoice?.affordable
          ? { type: "CHOOSE_DOMAIN" as const, id: domainChoice.id }
          : undefined;

  if (progressionChoice?.type === "CHOOSE_TECH") {
    return {
      command: createAutomationCommand(
        input.sessionPrefix,
        input.playerId,
        input.clientSeq,
        input.issuedAt,
        "CHOOSE_TECH",
        { techId: progressionChoice.id }
      ),
      diagnostic: createDiagnostic(input.playerId, input.sessionPrefix, {
        ...diagnosticBase,
        preplanReason: "choose_tech"
      })
    };
  }

  if (progressionChoice?.type === "CHOOSE_DOMAIN") {
    // Clockwork Stipend asks for a per-resource sub-choice. The AI picks
    // whichever offered resource it expects to use most. Priority: TITANIUM (forts,
    // most structures) > UMBRITE (outposts) > CRYSTAL (research, narrow use).
    const aiDomainPayload: { domainId: string; chosenTrickleResource?: ChosenTrickleResource } = {
      domainId: progressionChoice.id
    };
    if (progressionChoice.id === "clockwork-stipend") {
      const candidates: Array<{ resource: ChosenTrickleResource; priority: number }> = [
        { resource: "TITANIUM", priority: 0 },
        { resource: "UMBRITE", priority: 1 },
        { resource: "CRYSTAL", priority: 2 }
      ];
      let best = candidates[0]!;
      for (const candidate of candidates) {
        if (candidate.priority < best.priority) best = candidate;
      }
      aiDomainPayload.chosenTrickleResource = best.resource;
    }
    return {
      command: createAutomationCommand(
        input.sessionPrefix,
        input.playerId,
        input.clientSeq,
        input.issuedAt,
        "CHOOSE_DOMAIN",
        aiDomainPayload
      ),
      diagnostic: createDiagnostic(input.playerId, input.sessionPrefix, {
        ...diagnosticBase,
        preplanReason: "choose_domain"
      })
    };
  }

  // A flag saving up for its fight comes before the next recruit: sending costs nothing.
  const sendChoice = input.regimentTrain ? chooseAiRegimentSend(input.regimentTrain.defence, input.decisionCooldowns?.SEND_REGIMENT === true) : undefined;
  const sendDiagnostic = sendChoice ? { regimentSend: sendChoice.outcome } : {};
  if (sendChoice?.target) {
    return {
      command: createAutomationCommand(input.sessionPrefix, input.playerId, input.clientSeq, input.issuedAt, "SEND_REGIMENT", sendChoice.target),
      diagnostic: createDiagnostic(input.playerId, input.sessionPrefix, { ...diagnosticBase, ...sendDiagnostic, preplanReason: "send_regiment" })
    };
  }

  const regimentChoice = input.regimentTrain ? chooseAiRegimentTrain({ ...input.regimentTrain, coolingDown: input.decisionCooldowns?.TRAIN_REGIMENT === true }) : undefined;
  const regimentDiagnostic = { ...sendDiagnostic, ...(regimentChoice ? { regimentTrain: regimentChoice.outcome } : {}) };
  if (regimentChoice?.target) {
    return {
      command: createAutomationCommand(input.sessionPrefix, input.playerId, input.clientSeq, input.issuedAt, "TRAIN_REGIMENT", regimentChoice.target),
      diagnostic: createDiagnostic(input.playerId, input.sessionPrefix, { ...diagnosticBase, ...regimentDiagnostic, preplanReason: "train_regiment" })
    };
  }

  if (input.sessionPrefix === "ai-runtime" && input.domainIds?.includes("afc-exchequer-4") && (input.manpower ?? 0) < 20 && input.points >= 50) {
    return { command: createAutomationCommand(input.sessionPrefix, input.playerId, input.clientSeq, input.issuedAt, "RECRUIT_ANCILLARIES", { coin: Math.min(10, Math.floor(input.points / 10)) }), diagnostic: createDiagnostic(input.playerId, input.sessionPrefix, { ...diagnosticBase, ...regimentDiagnostic }) };
  }

  return {
    diagnostic: createDiagnostic(input.playerId, input.sessionPrefix, {
      ...diagnosticBase,
      ...regimentDiagnostic,
      preplanReason: summarizeDeferReason({
        techChoiceAffordable,
        domainChoiceAffordable,
        hasAnyProgressionChoice
      })
    })
  };
};
