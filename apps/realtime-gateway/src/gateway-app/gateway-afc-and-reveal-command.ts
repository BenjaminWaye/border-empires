import type { DurableCommandType } from "@border-empires/client-protocol";
import { dispatchTownFocusCommand } from "./gateway-town-focus-command.js";

type GatewayCommandMessage = { type: string; x?: number | undefined; y?: number | undefined; techId?: string; targetPlayerId?: string | undefined; coin?: number; tiles?: ReadonlyArray<{ x: number; y: number }>; focus?: string };
type DispatchDurableCommand = (type: DurableCommandType, payload: Record<string, unknown>, withMetadata?: boolean) => Promise<void>;

export const dispatchAfcOrRevealCommand = async (message: GatewayCommandMessage, dispatch: DispatchDurableCommand): Promise<boolean> => {
  // Town focus rides this passthrough so gateway-app.ts (over the line cap) needs no new branch.
  if (await dispatchTownFocusCommand(message, dispatch)) return true;
  if (message.type === "WITHDRAW_AND_REDEPLOY" || message.type === "REDEPLOY_HOUSE") {
    await dispatch(message.type, {});
    return true;
  }
  if (message.type === "RECRUIT_ANCILLARIES" && typeof message.coin === "number") {
    await dispatch("RECRUIT_ANCILLARIES", { coin: message.coin }, true);
    return true;
  }
  if ((message.type === "SUPPRESS_AETHER_TOWER" || message.type === "HIJACK_AETHER_TOWER" || message.type === "FORCED_ANCILLARIFICATION") && typeof message.x === "number" && typeof message.y === "number") {
    await dispatch(message.type, { x: message.x, y: message.y }, true);
    return true;
  }
  if (message.type === "REVEAL_EMPIRE" && message.targetPlayerId) {
    await dispatch("REVEAL_EMPIRE", { targetPlayerId: message.targetPlayerId }, true);
    return true;
  }
  if (message.type === "REVEAL_EMPIRE_STATS" && message.targetPlayerId) {
    await dispatch("REVEAL_EMPIRE_STATS", { targetPlayerId: message.targetPlayerId }, true);
    return true;
  }
  if (typeof message.x !== "number" || typeof message.y !== "number") return false;
  if (message.type === "REDEPLOY_AFC_MODULE" && message.techId) {
    await dispatch("REDEPLOY_AFC_MODULE", { x: message.x, y: message.y, techId: message.techId }, true);
    return true;
  }
  if (message.type === "SHIP_SALVAGE_TO_COURT" || message.type === "ACTIVATE_WAYSTATION" || message.type === "SURVEY_SWEEP") {
    await dispatch(message.type, { x: message.x, y: message.y }, true);
    return true;
  }
  if (message.type !== "BUILD_AFC" && message.type !== "CALL_DOWN_AFC") return false;
  await dispatch(message.type, { x: message.x, y: message.y }, true);
  return true;
};
