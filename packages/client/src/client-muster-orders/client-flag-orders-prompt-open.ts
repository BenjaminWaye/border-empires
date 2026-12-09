// Opens the "Give orders" prompt for a flag a Launch Attack raised without orders, and from it the flag's
// Orders panel through the Flag menu's own action (client-muster-tile-actions.ts), so both paths match.
import type { ClientState } from "../client-state/client-state.js";
import { dispatchMusterTileAction } from "../client-muster-tile-actions.js";
import { showFlagOrdersPrompt } from "./client-flag-orders-prompt.js";
import { isMusterOrdersSheetOpen } from "./client-muster-orders-sheet.js";

type FeedType = "combat" | "mission" | "error" | "info" | "alliance" | "tech";
type FeedSeverity = "info" | "success" | "warn" | "error";
const FEED_TYPES: readonly string[] = ["combat", "mission", "error", "info", "alliance", "tech"];
const FEED_SEVERITIES: readonly string[] = ["info", "success", "warn", "error"];

export type PromptFlagOrdersDeps = {
  sendGameMessage: (payload: unknown) => boolean;
  pushFeed: (message: string, type?: FeedType, severity?: FeedSeverity) => void;
  renderHud: () => void;
};

export const promptFlagOrders = (state: ClientState, x: number, y: number, deps: PromptFlagOrdersDeps): void => {
  // Never over an Orders panel the player is using: tapping it would throw away their picks.
  if (isMusterOrdersSheetOpen()) return;
  showFlagOrdersPrompt(x, y, () => {
    // The flag may have fallen or been disbanded while the prompt was up.
    const tile = state.tiles.get(`${x},${y}`);
    if (!tile?.muster || tile.muster.ownerId !== state.me) {
      deps.pushFeed(`The flag at (${x}, ${y}) is gone`, "combat", "warn");
      return;
    }
    state.selected = { x, y };
    // The Flag menu's feed takes any type and severity; the attack path's only its own.
    const pushFeed = (message: string, type?: string, severity?: string): void =>
      deps.pushFeed(
        message,
        type && FEED_TYPES.includes(type) ? (type as FeedType) : undefined,
        severity && FEED_SEVERITIES.includes(severity) ? (severity as FeedSeverity) : undefined
      );
    dispatchMusterTileAction("muster_orders", tile, { state, sendGameMessage: deps.sendGameMessage, pushFeed, renderHud: deps.renderHud });
  });
};
