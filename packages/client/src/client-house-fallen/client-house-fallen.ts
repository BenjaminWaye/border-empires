// HOUSE_FALLEN: the player's own action took a House's last land. Says so on that tile, over the plain
// "Victory", and in the Chronicle. It never means the House is gone for good: it may land again at once.
import { HOUSE_FALLEN_MESSAGE_TYPE } from "@border-empires/shared";
import { showActionMarker } from "../client-action-markers/client-action-markers.js";
import { playerDisplayNameForOwnerFromState } from "../client-owner-name/client-owner-name.js";
import type { ClientState } from "../client-state/client-state.js";
import type { FeedEntry } from "../client-types.js";

/** Applies HOUSE_FALLEN. True when `msg` was one (even if malformed), so the network dispatcher stops there. */
export const handleHouseFallenMessage = (
  msg: Record<string, unknown>,
  state: Pick<ClientState, "me" | "meName" | "playerNames" | "leaderboard">,
  pushFeed: (entry: FeedEntry) => void,
  renderHud: () => void,
  nowMs: number = Date.now()
): boolean => {
  if (msg.type !== HOUSE_FALLEN_MESSAGE_TYPE) return false;
  const { x, y, fallenPlayerId } = msg;
  if (typeof x !== "number" || typeof y !== "number" || !Number.isFinite(x) || !Number.isFinite(y) || typeof fallenPlayerId !== "string") return true;
  const label = `${playerDisplayNameForOwnerFromState(state, fallenPlayerId) ?? "A rival House"} has fallen`;
  showActionMarker(x, y, label, nowMs);
  pushFeed({ title: label, text: `You took its last land at (${x}, ${y}).`, type: "combat", severity: "success", at: nowMs, focusX: x, focusY: y, actionLabel: "Center" });
  renderHud();
  return true;
};
