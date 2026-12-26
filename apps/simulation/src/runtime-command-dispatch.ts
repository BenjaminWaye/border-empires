import type { CommandEnvelope } from "@border-empires/sim-protocol";
import type { FrontierCommandType } from "@border-empires/game-domain";

export type RuntimeCommandDispatchHandlers = {
  handleWithdrawAndRedeployCommand?: (command: CommandEnvelope) => void;
  handleAfcSpecializationCommand?: (command: CommandEnvelope) => void;
  handleCallDownAfcCommand?: (command: CommandEnvelope) => void;
  emitUnsupported: (command: CommandEnvelope) => void;
  handleCheckStrandedRegionCommand: (command: CommandEnvelope) => void;
  handleWatchMusterCommand: (command: CommandEnvelope) => void;
  handleUnwatchMusterCommand: (command: CommandEnvelope) => void;
  handleSettleCommand: (command: CommandEnvelope) => void;
  handleBuildStructureCommand: (command: CommandEnvelope) => void;
  normalizeLegacyBuildCommand: (command: CommandEnvelope) => CommandEnvelope;
  handleSetMusterCommand: (command: CommandEnvelope) => void;
  handleClearMusterCommand: (command: CommandEnvelope) => void;
  handleUpgradeMusterCapCommand: (command: CommandEnvelope) => void;
  handleTrainRegimentCommand: (command: CommandEnvelope) => void;
  handleSendRegimentCommand: (command: CommandEnvelope) => void;
  handleCancelCaptureCommand: (command: CommandEnvelope) => void;
  handleCancelFortBuildCommand: (command: CommandEnvelope) => void;
  handleCancelStructureBuildCommand: (command: CommandEnvelope) => void;
  handleRushBuyCommand: (command: CommandEnvelope) => void;
  handleCancelSettleCommand: (command: CommandEnvelope) => void;
  handleRemoveStructureCommand: (command: CommandEnvelope) => void;
  handleCancelSiegeBatteryBuildCommand: (command: CommandEnvelope) => void;
  handleUncaptureTileCommand: (command: CommandEnvelope) => void;
  handleChooseTechCommand: (command: CommandEnvelope) => void;
  handleChooseDomainCommand: (command: CommandEnvelope) => void;
  handleSetConverterStructureEnabledCommand: (command: CommandEnvelope) => void;
  handleSetObservatoryEnabledCommand: (command: CommandEnvelope) => void;
  handleSetConverterStructureModeCommand: (command: CommandEnvelope) => void;
  handleRevealEmpireCommand: (command: CommandEnvelope) => void;
  handleRevealEmpireStatsCommand: (command: CommandEnvelope) => void;
  handleSurveySweepCommand: (command: CommandEnvelope) => void;
  handleAetherLanceCommand: (command: CommandEnvelope) => void;
  handleAetherEmpCommand: (command: CommandEnvelope) => void;
  handleCastAetherBridgeCommand: (command: CommandEnvelope) => void;
  handleCastAetherWallCommand: (command: CommandEnvelope) => void;
  handleSiphonTileCommand: (command: CommandEnvelope) => void;
  handlePurgeSiphonCommand: (command: CommandEnvelope) => void;
  handleCancelSiphonCommand: (command: CommandEnvelope) => void;
  handleCreateMountainCommand: (command: CommandEnvelope) => void;
  handleRemoveMountainCommand: (command: CommandEnvelope) => void;
  handleRetortRecastCommand: (command: CommandEnvelope) => void;
  handleSkyDockBombardCommand: (command: CommandEnvelope) => void;
  handleImperialExchangeLevyCommand: (command: CommandEnvelope) => void;
  handleSovereignSiegeEngineStrikeCommand: (command: CommandEnvelope) => void;
  handleAegisLockCommand: (command: CommandEnvelope) => void;
  handleAstralDockLaunchCommand: (command: CommandEnvelope) => void;
  handleTitaniumLevyMusterCommand: (command: CommandEnvelope) => void;
  handleSetAutoSettlePrefsCommand: (command: CommandEnvelope) => void;
  handleNameIslandCommand: (command: CommandEnvelope) => void;
  handleChooseHouseChargesCommand: (command: CommandEnvelope) => void;
  handleActivateWaystationCommand: (command: CommandEnvelope) => void;
  handleAiEnvoyRevealCommand: (command: CommandEnvelope) => void;
  handleExploreCommand: (command: CommandEnvelope) => void;
  handleRecallScoutCommand: (command: CommandEnvelope) => void;
  handleScoutReportSeenCommand: (command: CommandEnvelope) => void;
  handleScoutCampLeadDoneCommand: (command: CommandEnvelope) => void;
  handleUpgradeTownTierCommand: (command: CommandEnvelope) => void;
  handleSyncAllianceCommand: (command: CommandEnvelope) => void;
  handleSyncTruceCommand: (command: CommandEnvelope) => void;
  handleCancelResourceSupplyCommand: (command: CommandEnvelope) => void;
  handleDiplomacySettlementCommand: (command: CommandEnvelope) => void;
  handleFrontierCommand: (command: CommandEnvelope, actionType: FrontierCommandType) => void;
  handleDevQueueEnqueueCommand: (command: CommandEnvelope) => void;
  handleDevQueueCancelCommand: (command: CommandEnvelope) => void;
  handleDevQueueMoveToFrontCommand: (command: CommandEnvelope) => void;
  handleWaypointEnqueueCommand: (command: CommandEnvelope) => void;
  handleWaypointCancelCommand: (command: CommandEnvelope) => void;
  handleWaypointCancelAllCommand: (command: CommandEnvelope) => void;
  handleClaimContinuationSetCommand: (command: CommandEnvelope) => void;
};

export const commandScheduling = (command: CommandEnvelope): "immediate" | "background" =>
  command.type !== "SYNC_ALLIANCE" &&
  command.type !== "SYNC_TRUCE" &&
  command.type !== "SETTLE_DIPLOMACY_TERMS" &&
  command.type !== "CANCEL_RESOURCE_SUPPLY" &&
  (command.sessionId.startsWith("ai-runtime:") || command.sessionId.startsWith("system-runtime:"))
    ? "background"
    : "immediate";

export const dispatchRuntimeCommand = (command: CommandEnvelope, handlers: RuntimeCommandDispatchHandlers): void => {
  if (!isSupportedRuntimeCommand(command)) {
    handlers.emitUnsupported(command);
    return;
  }
  // REDEPLOY_HOUSE shares the withdraw handler slot: runtime.ts is over the line cap (afc-withdraw.ts routes it).
  if (command.type === "WITHDRAW_AND_REDEPLOY" || command.type === "REDEPLOY_HOUSE") return handlers.handleWithdrawAndRedeployCommand?.(command);
  if (command.type === "SETTLE") return handlers.handleSettleCommand(command);
  if ((command.type as string) === "BUILD_STRUCTURE") return handlers.handleBuildStructureCommand(command);
  if (isLegacyBuildCommand(command)) return handlers.handleBuildStructureCommand(handlers.normalizeLegacyBuildCommand(command));
  if ((command.type as string) === "SET_MUSTER") return handlers.handleSetMusterCommand(command);
  if ((command.type as string) === "CLEAR_MUSTER") return handlers.handleClearMusterCommand(command);
  if ((command.type as string) === "UPGRADE_MUSTER_CAP") return handlers.handleUpgradeMusterCapCommand(command);
  if ((command.type as string) === "WATCH_MUSTER") return handlers.handleWatchMusterCommand(command);
  if (command.type === "CHECK_STRANDED_REGION") return handlers.handleCheckStrandedRegionCommand(command);
  if (command.type === "AI_ENVOY_REVEAL") return handlers.handleAiEnvoyRevealCommand(command);
  if ((command.type as string) === "UNWATCH_MUSTER") return handlers.handleUnwatchMusterCommand(command);
  if (command.type === "CANCEL_CAPTURE") return handlers.handleCancelCaptureCommand(command);
  if (command.type === "CANCEL_FORT_BUILD") return handlers.handleCancelFortBuildCommand(command);
  if (command.type === "CANCEL_STRUCTURE_BUILD") return handlers.handleCancelStructureBuildCommand(command);
  if (command.type === "RUSH_BUY") return handlers.handleRushBuyCommand(command);
  if (command.type === "CANCEL_SETTLE") return handlers.handleCancelSettleCommand(command);
  if (command.type === "REMOVE_STRUCTURE") return handlers.handleRemoveStructureCommand(command);
  if (command.type === "CANCEL_SIEGE_BATTERY_BUILD") return handlers.handleCancelSiegeBatteryBuildCommand(command);
  if (command.type === "UNCAPTURE_TILE") return handlers.handleUncaptureTileCommand(command);
  if (command.type === "CHOOSE_TECH") return handlers.handleChooseTechCommand(command);
  if (command.type === "CHOOSE_DOMAIN") return handlers.handleChooseDomainCommand(command);
  if (command.type === "SET_CONVERTER_STRUCTURE_ENABLED") return handlers.handleSetConverterStructureEnabledCommand(command);
  if (command.type === "SET_CONVERTER_STRUCTURE_MODE") return handlers.handleSetConverterStructureModeCommand(command);
  if (command.type === "SET_OBSERVATORY_ENABLED") return handlers.handleSetObservatoryEnabledCommand(command);
  if (command.type === "REVEAL_EMPIRE") return handlers.handleRevealEmpireCommand(command);
  if (command.type === "REVEAL_EMPIRE_STATS") return handlers.handleRevealEmpireStatsCommand(command);
  if (command.type === "SURVEY_SWEEP") return handlers.handleSurveySweepCommand(command);
  if (command.type === "AETHER_LANCE") return handlers.handleAetherLanceCommand(command);
  if (command.type === "FORCED_ANCILLARIFICATION" || command.type === "SUPPRESS_AETHER_TOWER" || command.type === "HIJACK_AETHER_TOWER" || command.type === "RECRUIT_ANCILLARIES" || command.type === "SHIP_SALVAGE_TO_COURT") return handlers.handleAfcSpecializationCommand?.(command);
  if (command.type === "CALL_DOWN_AFC") return handlers.handleCallDownAfcCommand?.(command);
  if (command.type === "AETHER_EMP") return handlers.handleAetherEmpCommand(command);
  if (command.type === "CAST_AETHER_BRIDGE") return handlers.handleCastAetherBridgeCommand(command);
  if (command.type === "CAST_AETHER_WALL") return handlers.handleCastAetherWallCommand(command);
  if (command.type === "SIPHON_TILE") return handlers.handleSiphonTileCommand(command);
  if (command.type === "PURGE_SIPHON") return handlers.handlePurgeSiphonCommand(command);
  if (command.type === "CANCEL_SIPHON") return handlers.handleCancelSiphonCommand(command);
  if (command.type === "CREATE_MOUNTAIN") return handlers.handleCreateMountainCommand(command);
  if (command.type === "REMOVE_MOUNTAIN") return handlers.handleRemoveMountainCommand(command);
  if (command.type === "RETORT_RECAST") return handlers.handleRetortRecastCommand(command);
  if (command.type === "REDEPLOY_AFC_MODULE" || command.type === "BUILD_AFC" || command.type === "ASSIGN_REFINERY_FIELD" || command.type === "SET_TOWN_FOCUS") return handlers.handleBuildStructureCommand(command);
  if (command.type === "SKY_DOCK_BOMBARD") return handlers.handleSkyDockBombardCommand(command);
  if (command.type === "IMPERIAL_EXCHANGE_LEVY") return handlers.handleImperialExchangeLevyCommand(command);
  if (command.type === "SOVEREIGN_SIEGE_ENGINE_STRIKE") return handlers.handleSovereignSiegeEngineStrikeCommand(command);
  if (command.type === "AEGIS_LOCK") return handlers.handleAegisLockCommand(command);
  if (command.type === "ASTRAL_DOCK_LAUNCH") return handlers.handleAstralDockLaunchCommand(command);
  if (command.type === "TITANIUM_LEVY_MUSTER") return handlers.handleTitaniumLevyMusterCommand(command);
  if (command.type === "SET_AUTO_SETTLE_PREFS") return handlers.handleSetAutoSettlePrefsCommand(command);
  if (command.type === "NAME_ISLAND") return handlers.handleNameIslandCommand(command);
  if (command.type === "CHOOSE_HOUSE_CHARGES") return handlers.handleChooseHouseChargesCommand(command);
  if (command.type === "TRAIN_REGIMENT") return handlers.handleTrainRegimentCommand(command);
  if (command.type === "SEND_REGIMENT") return handlers.handleSendRegimentCommand(command);
  if (command.type === "ACTIVATE_WAYSTATION") return handlers.handleActivateWaystationCommand(command);
  if (command.type === "EXPLORE") return handlers.handleExploreCommand(command);
  if (command.type === "RECALL_SCOUT") return handlers.handleRecallScoutCommand(command);
  if (command.type === "SCOUT_REPORT_SEEN") return handlers.handleScoutReportSeenCommand(command);
  if (command.type === "SCOUT_CAMP_LEAD_DONE") return handlers.handleScoutCampLeadDoneCommand(command);
  if (command.type === "UPGRADE_TOWN_TIER") return handlers.handleUpgradeTownTierCommand(command);
  if (command.type === "SYNC_ALLIANCE") return handlers.handleSyncAllianceCommand(command);
  if (command.type === "SYNC_TRUCE") return handlers.handleSyncTruceCommand(command);
  if (command.type === "CANCEL_RESOURCE_SUPPLY") return handlers.handleCancelResourceSupplyCommand(command);
  if (command.type === "SETTLE_DIPLOMACY_TERMS") return handlers.handleDiplomacySettlementCommand(command);
  if (command.type === "ATTACK" || command.type === "EXPAND") {
    handlers.handleFrontierCommand(command, command.type);
    return;
  }
  if ((command.type as string) === "DEV_QUEUE_ENQUEUE") return handlers.handleDevQueueEnqueueCommand(command);
  if ((command.type as string) === "DEV_QUEUE_CANCEL") return handlers.handleDevQueueCancelCommand(command);
  if ((command.type as string) === "DEV_QUEUE_MOVE_TO_FRONT") return handlers.handleDevQueueMoveToFrontCommand(command);
  if ((command.type as string) === "WAYPOINT_ENQUEUE") return handlers.handleWaypointEnqueueCommand(command);
  if ((command.type as string) === "WAYPOINT_CANCEL") return handlers.handleWaypointCancelCommand(command);
  if ((command.type as string) === "WAYPOINT_CANCEL_ALL") return handlers.handleWaypointCancelAllCommand(command);
  if ((command.type as string) === "CLAIM_CONTINUATION_SET") return handlers.handleClaimContinuationSetCommand(command);
};

const isLegacyBuildCommand = (command: CommandEnvelope): boolean =>
  command.type === "BUILD_FORT" ||
  command.type === "BUILD_OBSERVATORY" ||
  command.type === "BUILD_SIEGE_BATTERY" ||
  command.type === "BUILD_ECONOMIC_STRUCTURE";

const isSupportedRuntimeCommand = (command: CommandEnvelope): boolean =>
  command.type === "ATTACK" ||
  command.type === "EXPAND" ||
  command.type === "SETTLE" ||
  (command.type as string) === "BUILD_STRUCTURE" ||
  isLegacyBuildCommand(command) ||
  (command.type as string) === "SET_MUSTER" ||
  (command.type as string) === "CLEAR_MUSTER" ||
  (command.type as string) === "UPGRADE_MUSTER_CAP" ||
  (command.type as string) === "WATCH_MUSTER" ||
  (command.type as string) === "UNWATCH_MUSTER" ||
  command.type === "CHECK_STRANDED_REGION" ||
  command.type === "AI_ENVOY_REVEAL" ||
  command.type === "CANCEL_CAPTURE" ||
  command.type === "CANCEL_FORT_BUILD" ||
  command.type === "CANCEL_STRUCTURE_BUILD" ||
  command.type === "RUSH_BUY" ||
  command.type === "CANCEL_SETTLE" ||
  command.type === "REMOVE_STRUCTURE" ||
  command.type === "CANCEL_SIEGE_BATTERY_BUILD" ||
  command.type === "UNCAPTURE_TILE" ||
  command.type === "CHOOSE_TECH" ||
  command.type === "CHOOSE_DOMAIN" ||
  command.type === "SET_CONVERTER_STRUCTURE_ENABLED" ||
  command.type === "SET_CONVERTER_STRUCTURE_MODE" ||
  command.type === "ASSIGN_REFINERY_FIELD" ||
  command.type === "SET_TOWN_FOCUS" ||
  command.type === "SET_OBSERVATORY_ENABLED" ||
  command.type === "REVEAL_EMPIRE" ||
  command.type === "REVEAL_EMPIRE_STATS" ||
  command.type === "SURVEY_SWEEP" ||
  command.type === "AETHER_LANCE" ||
  command.type === "AETHER_EMP" ||
  command.type === "SUPPRESS_AETHER_TOWER" ||
  command.type === "HIJACK_AETHER_TOWER" ||
  command.type === "RECRUIT_ANCILLARIES" ||
  command.type === "SHIP_SALVAGE_TO_COURT" ||
  command.type === "FORCED_ANCILLARIFICATION" ||
  command.type === "CAST_AETHER_BRIDGE" ||
  command.type === "CAST_AETHER_WALL" ||
  command.type === "SIPHON_TILE" ||
  command.type === "PURGE_SIPHON" ||
  command.type === "CANCEL_SIPHON" ||
  command.type === "CREATE_MOUNTAIN" ||
  command.type === "REMOVE_MOUNTAIN" ||
  command.type === "RETORT_RECAST" ||
  command.type === "REDEPLOY_AFC_MODULE" ||
  command.type === "WITHDRAW_AND_REDEPLOY" ||
  command.type === "REDEPLOY_HOUSE" ||
  command.type === "BUILD_AFC" ||
  command.type === "CALL_DOWN_AFC" ||
  command.type === "SKY_DOCK_BOMBARD" ||
  command.type === "IMPERIAL_EXCHANGE_LEVY" ||
  command.type === "SOVEREIGN_SIEGE_ENGINE_STRIKE" ||
  command.type === "AEGIS_LOCK" ||
  command.type === "ASTRAL_DOCK_LAUNCH" ||
  command.type === "TITANIUM_LEVY_MUSTER" ||
  command.type === "SET_AUTO_SETTLE_PREFS" ||
  command.type === "NAME_ISLAND" ||
  command.type === "CHOOSE_HOUSE_CHARGES" ||
  command.type === "TRAIN_REGIMENT" ||
  command.type === "SEND_REGIMENT" ||
  command.type === "ACTIVATE_WAYSTATION" ||
  command.type === "EXPLORE" ||
  command.type === "RECALL_SCOUT" ||
  command.type === "SCOUT_REPORT_SEEN" ||
  command.type === "SCOUT_CAMP_LEAD_DONE" ||
  command.type === "UPGRADE_TOWN_TIER" ||
  command.type === "SYNC_ALLIANCE" ||
  command.type === "SYNC_TRUCE" ||
  command.type === "SETTLE_DIPLOMACY_TERMS" ||
  command.type === "CANCEL_RESOURCE_SUPPLY" ||
  (command.type as string) === "DEV_QUEUE_ENQUEUE" ||
  (command.type as string) === "DEV_QUEUE_CANCEL" ||
  (command.type as string) === "DEV_QUEUE_MOVE_TO_FRONT" ||
  (command.type as string) === "WAYPOINT_ENQUEUE" ||
  (command.type as string) === "WAYPOINT_CANCEL" ||
  (command.type as string) === "WAYPOINT_CANCEL_ALL" ||
  (command.type as string) === "CLAIM_CONTINUATION_SET";
