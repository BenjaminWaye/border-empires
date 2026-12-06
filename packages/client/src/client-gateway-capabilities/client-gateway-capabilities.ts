import type { ClientState } from "../client-state/client-state.js";

const REWRITE_MESSAGE_LABELS: Record<string, string> = {
  RESOURCE_TRADE_REQUEST: "Resource trade offers", RESOURCE_TRADE_ACCEPT: "Resource trade acceptance", RESOURCE_TRADE_REJECT: "Resource offer dismissal", RESOURCE_TRADE_END: "End resource supply", RESOURCE_TRADE_SYNC: "Resource trade state",
  ALLIANCE_ACCEPT: "Accepting fealty",
  ALLIANCE_BREAK: "Breaking oaths of fealty",
  ALLIANCE_REQUEST: "Fealty offers",
  BUILD_ECONOMIC_STRUCTURE: "Economic structures",
  ASSIGN_REFINERY_FIELD: "Refinery field changes",
  BUILD_FORT: "Fort building",
  BUILD_OBSERVATORY: "Aether Tower building",
  BUILD_SIEGE_BATTERY: "Siege Battery building",
  CANCEL_CAPTURE: "Capture cancellation",
  CANCEL_STRUCTURE_BUILD: "Build cancellation",
  CAST_AETHER_BRIDGE: "Aether Bridge",
  CAST_AETHER_WALL: "Aether Wall",
  AETHER_LANCE: "Aether Purge",
  CHOOSE_DOMAIN: "Domain choices",
  CHOOSE_TECH: "Manifest unlocks",
  CREATE_MOUNTAIN: "Mountain creation",
  PURGE_SIPHON: "Siphon purge",
  CANCEL_SIPHON: "Cancel siphon",
  RETORT_RECAST: "Retort Transmutation",
  BUILD_AFC: "AFC construction",
  CALL_DOWN_AFC: "AFC call-down",
  REMOVE_MOUNTAIN: "Mountain removal",
  REMOVE_STRUCTURE: "Structure removal",
  REVEAL_EMPIRE: "Empire reveal",
  REVEAL_EMPIRE_STATS: "Empire stats reveal",
  RUSH_BUY: "Rush-buy",
    SET_CONVERTER_STRUCTURE_ENABLED: "Converter structure toggles",
    SET_CONVERTER_STRUCTURE_MODE: "Converter mode flips",
  SET_OBSERVATORY_ENABLED: "Aether Tower toggles",
  SET_TOWN_FOCUS: "Town focus",
  SETTLE: "Garrison",
  SIPHON_TILE: "Siphon",
  TRUCE_ACCEPT: "Truce acceptance",
  TRUCE_BREAK: "Truce changes",
  TRUCE_REQUEST: "Truce offers",
  UNCAPTURE_TILE: "Territory abandonment"
};

export const rewriteGatewaySupportsMessageType = (
  state: Pick<ClientState, "serverSupportedMessageTypes">,
  messageType: string
): boolean => state.serverSupportedMessageTypes.size === 0 || state.serverSupportedMessageTypes.has(messageType);

export const unsupportedRewriteMessageDetail = (messageType: string): string => {
  const label = REWRITE_MESSAGE_LABELS[messageType] ?? messageType;
  return `${label} are not yet migrated to the rewrite gateway. Use the legacy server path for that action.`;
};
