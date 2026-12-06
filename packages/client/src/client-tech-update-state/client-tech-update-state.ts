import { focusAfcForResearchedModule } from "../client-afc-locate/client-afc-locate.js";
import { afcModuleWaitingMessage, isAfcModuleWaitingForSlot } from "../client-afc-slot-notices/client-afc-slot-notices.js";
import { isChosenTrickleResource } from "@border-empires/shared";
import type { ClientState } from "../client-state/client-state.js";

type TechUpdateMessage = {
  status?: "started" | "completed" | undefined;
  techRootId?: string | undefined;
  currentResearch?: ClientState["currentResearch"] | undefined;
  techIds?: string[] | undefined;
  nextChoices?: string[] | undefined;
  availableTechPicks?: number | undefined;
  developmentProcessLimit?: number | undefined;
  activeDevelopmentProcessCount?: number | undefined;
  mods?: ClientState["mods"] | undefined;
  modBreakdown?: ClientState["modBreakdown"] | undefined;
  incomePerMinute?: number | undefined;
  missions?: ClientState["missions"] | undefined;
  techCatalog?: ClientState["techCatalog"] | undefined;
  domainIds?: string[] | undefined;
  domainChoices?: string[] | undefined;
  domainCatalog?: ClientState["domainCatalog"] | undefined;
  revealCapacity?: number | undefined;
  activeRevealTargets?: string[] | undefined;
  gold?: number | undefined;
  strategicResources?: ClientState["strategicResources"] | undefined;
};

const normalizeTechCatalog = (catalog: ClientState["techCatalog"] | undefined): ClientState["techCatalog"] | undefined =>
  catalog?.map((tech) => ({
    ...tech,
    tier: typeof tech.tier === "number" && Number.isFinite(tech.tier) ? Math.max(1, Math.min(7, Math.round(tech.tier))) : tech.tier
  }));

// "Reward is ready" pulse: glow a tech card
// the instant it crosses from unaffordable to affordable. A tech seen for the first time
// (no prior value tracked) never pulses, so a fresh load/reconnect doesn't light up everything.
export const TECH_AFFORDABILITY_PULSE_MS = 2200;
export const updateTechAffordabilityPulses = (state: ClientState, now: number): void => {
  for (const tech of state.techCatalog) {
    const isAffordable = state.gold >= tech.requirements.gold;
    if (isAffordable && state.techAffordableByTechId.get(tech.id) === false) {
      state.techAffordablePulseUntilByTechId.set(tech.id, now + TECH_AFFORDABILITY_PULSE_MS);
    }
    state.techAffordableByTechId.set(tech.id, isAffordable);
  }
};

export const applyTechUpdateToState = (
  state: ClientState,
  msg: TechUpdateMessage,
  pushFeed: (message: string, type: string, severity: string) => void
): void => {
  const status = msg.status;
  const pendingTechId = state.pendingTechUnlockId;
  const previousSelectedTechId = state.techUiSelectedId;
  const previousTechIds = state.techIds;
  state.techRootId = msg.techRootId;
  state.currentResearch = msg.currentResearch ?? undefined;
  state.pendingTechUnlockId = "";
  state.pendingTechUnlockAt = 0;
  state.techIds = msg.techIds ?? [];
  state.techChoices = msg.nextChoices ?? [];
  state.availableTechPicks = msg.availableTechPicks ?? state.availableTechPicks;
  state.developmentProcessLimit = msg.developmentProcessLimit ?? state.developmentProcessLimit;
  state.activeDevelopmentProcessCount = msg.activeDevelopmentProcessCount ?? state.activeDevelopmentProcessCount;
  state.mods = msg.mods ?? state.mods;
  state.modBreakdown = msg.modBreakdown ?? state.modBreakdown;
  state.incomePerMinute = msg.incomePerMinute ?? state.incomePerMinute;
  state.missions = msg.missions ?? state.missions;
  state.techCatalog = normalizeTechCatalog(msg.techCatalog) ?? state.techCatalog;
  state.domainIds = msg.domainIds ?? state.domainIds;
  const incomingTrickle = (msg as { chosenTrickleResource?: unknown }).chosenTrickleResource;
  if (isChosenTrickleResource(incomingTrickle)) state.chosenTrickleResource = incomingTrickle;
  state.domainChoices = msg.domainChoices ?? state.domainChoices;
  state.domainCatalog = msg.domainCatalog ?? state.domainCatalog;
  state.revealCapacity = msg.revealCapacity ?? state.revealCapacity;
  state.activeRevealTargets = msg.activeRevealTargets ?? state.activeRevealTargets;
  if (typeof msg.gold === "number") state.gold = msg.gold;
  if (msg.strategicResources) state.strategicResources = { ...state.strategicResources, ...msg.strategicResources };
  updateTechAffordabilityPulses(state, Date.now());

  if (status !== "completed") return;

  const completedTechId =
    pendingTechId && state.techIds.includes(pendingTechId) ? pendingTechId : state.techIds[state.techIds.length - 1];
  const completedTech = state.techCatalog.find((tech) => tech.id === completedTechId);
  pushFeed(`Research completed: ${completedTech?.name ?? completedTechId ?? "unknown"}.`, "tech", "success");
  const moduleWaiting = completedTech?.manifestCategory === "AFC_MODULE" && completedTechId !== undefined && isAfcModuleWaitingForSlot(state, completedTechId);
  if (moduleWaiting) pushFeed(afcModuleWaitingMessage(completedTech.name), "tech", "warn");

  state.techDetailOpen = false;
  state.structureInfoKey = "";
  state.crystalAbilityInfoKey = "";
  // An AFC module docks the moment it is researched: show the map at that AFC
  // so its delivery animation is seen, instead of switching to the tech panel.
  const focusedAfc = completedTech?.manifestCategory === "AFC_MODULE" && !moduleWaiting && completedTechId && focusAfcForResearchedModule(state, completedTechId);
  state.activePanel = focusedAfc ? null : "tech";
  // Only a module that just docked closes the Manifest: the simulation also sends "completed" on plain refreshes
  // (prices, gold) that bring no new tech, and those must not shut the screen you are reading.
  if (focusedAfc && !previousTechIds.includes(completedTechId)) state.afcModuleLandingFocus = true;

  const preferredSelection =
    (previousSelectedTechId && state.techChoices.includes(previousSelectedTechId) && previousSelectedTechId) ||
    state.techChoices[0] ||
    completedTechId ||
    previousSelectedTechId;
  state.techUiSelectedId = preferredSelection ?? "";
};
