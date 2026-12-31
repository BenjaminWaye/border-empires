// Orders for one of your flags, from the Flag menu: a low panel docked at the bottom (owner 2026-12-09,
// replacing a separate confirm step). Opening it brings the flag into view, and the map marks what the
// picked order goes after as you pick (client-muster-order-marks.ts, both renderers), so Set orders sends
// at once. The marks stay a few seconds after the orders go out.
import { confirmProtectionEnd } from "../client-newcomer-protection/client-newcomer-protection-confirm.js";
import { WORLD_HEIGHT, wrapY } from "@border-empires/shared";
import type { ClientState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";
import { advanceSupplyTradeNote } from "../client-supply-trade-attack-warning/client-supply-trade-attack-warning.js";
import { advanceReachOwnerIds, advanceSupplyTradeWarning, confirmSupplyTradeEnd, type SupplyTradeSheet } from "../client-flag-supply-trade-confirm/client-flag-supply-trade-confirm.js";
import { musterSiegeReason, ownTileSiegeAt } from "../client-muster-siege/client-muster-siege.js";
import { playerDisplayNameForOwnerFromState } from "../client-owner-name/client-owner-name.js";
import { requestHudV2MapReveal } from "../client-hud-v2/client-hud-v2-map-reveal.js";
import { showMusterOrdersSheet, type MusterOrderChoiceMade, type MusterOrdersSheetOptions } from "./client-muster-orders-sheet.js";
import { sendMusterOrders } from "./client-muster-orders-send.js";
import { spendSliderFlagCap } from "./client-muster-order-spend.js";
import { housesInFlagReach } from "./client-muster-order-houses.js";
import { ORDER_PREVIEW_AFTER_SET_MS, clearOrderPreview, orderPreview, setOrderPreview } from "./client-muster-order-preview.js";

export type MusterOrdersFlowDeps = {
  state: ClientState;
  sendGameMessage: (payload: unknown) => boolean;
  pushFeed: (msg: string, type?: string, severity?: string) => void;
  /** The flag's status line and size for the sheet (client-muster-tile-actions.ts). */
  status: string;
  flagCap: number | undefined;
  onAttackOrderSent: () => void;
  showSupplyTradeSheet?: SupplyTradeSheet | undefined;
  showOrdersSheet?: ((options: MusterOrdersSheetOptions) => boolean) | undefined;
  renderHud?: (() => void) | undefined;
};

/** The panel's width breakpoint (client-effort-confirm-sheet-style.css): at or below it the panel is the bottom half. */
const PHONE_PANEL_MAX_WIDTH = 480;

/**
 * How many tiles to centre the camera south of the flag so the flag sits in the middle of the free top half
 * of a phone screen, not on the panel's top edge (the panel takes the bottom half). 0 on a wider screen, where
 * the panel sits in the corner. `zoom` is pixels per tile.
 */
export const phonePanelShiftTiles = (zoom: number): number => {
  if (typeof window === "undefined" || window.innerWidth > PHONE_PANEL_MAX_WIDTH || !(zoom > 0)) return 0;
  return Math.round((window.innerHeight * 0.25) / zoom);
};

/** Opens the Orders panel for the flag at (x, y). */
export const openMusterOrders = (tile: Tile, x: number, y: number, deps: MusterOrdersFlowDeps): void => {
  const muster = tile.muster;
  if (!muster) return;
  const { state } = deps;
  const now = Date.now();
  const siege = ownTileSiegeAt(state, x, y, now);
  const houses = housesInFlagReach(state, x, y, now);
  const from = { x, y };
  // Take towns already digging keeps its House (the server pins it on the flag as focusOwnerId).
  const previewHouse = (order: MusterOrderChoiceMade["order"] | undefined, houseId: string | undefined): string | undefined =>
    order === "towns" ? (muster.focus === "TOWNS" ? muster.focusOwnerId : undefined) : houseId;
  const houseNameOf = (id: string): string => houses.find((h) => h.id === id)?.name ?? playerDisplayNameForOwnerFromState(state, id) ?? "that House";
  const send = (choice: MusterOrderChoiceMade): void => {
    // The panel may have sat open while the flag was disbanded or lost: SET_MUSTER on a bare tile would
    // stage a new flag, so act only on a flag of ours still there.
    const current = state.tiles.get(`${x},${y}`)?.muster;
    if (!current || current.ownerId !== state.me) {
      deps.pushFeed(`The flag at (${x}, ${y}) is gone`, "combat", "warn");
      clearOrderPreview(state);
      return;
    }
    const markAfterSend = (): void => {
      const tiles = orderPreview(state, x, y, choice.order, previewHouse(choice.order, choice.houseId)).tiles;
      setOrderPreview(state, from, tiles, Date.now() + ORDER_PREVIEW_AFTER_SET_MS);
    };
    // Keep the marks up while a supply-trade confirm asks; declined, they go after the usual few seconds.
    markAfterSend();
    sendMusterOrders(choice, x, y, houses, {
      sendGameMessage: deps.sendGameMessage,
      pushFeed: deps.pushFeed,
      // Attacking orders end supply trades with anyone in the flag's reach: confirm that first.
      confirmAttack: (proceed) => confirmSupplyTradeEnd(advanceSupplyTradeWarning(state, x, y), "Advance", () => confirmProtectionEnd(state, advanceReachOwnerIds(state, x, y), "Advance", proceed, deps.showSupplyTradeSheet), deps.showSupplyTradeSheet),
      onAttackOrderSent: () => {
        markAfterSend();
        deps.onAttackOrderSent();
      }
    });
  };
  // Bring the flag into view: its marks sit around it. On a phone a HUD v2 screen or side panel may be
  // over the map; close it so the marks show.
  state.camX = x;
  state.camY = wrapY(y + phonePanelShiftTiles(state.zoom), WORLD_HEIGHT);
  state.camSubX = 0;
  state.camSubY = 0;
  requestHudV2MapReveal();
  deps.renderHud?.();
  (deps.showOrdersSheet ?? showMusterOrdersSheet)({
    x,
    y,
    mode: muster.mode,
    status: deps.status,
    siegeReason: siege ? musterSiegeReason(siege, now) : undefined,
    attackNote: advanceSupplyTradeNote(state),
    focus: muster.focus,
    focusOwnerId: muster.focusOwnerId,
    houses,
    flagCap: spendSliderFlagCap(deps.flagCap),
    spendCap: muster.spendCap,
    commitManpower: muster.commitManpower,
    // Mark what the picked order goes after on the map, in both renderers, and say what is marked.
    onPreview: (order, houseId) => {
      if (!order) return clearOrderPreview(state);
      const house = previewHouse(order, houseId);
      const preview = orderPreview(state, x, y, order, house, houseNameOf);
      // Empty is shown as empty: the flag's current orders must not show for a pick that marks nothing.
      setOrderPreview(state, from, preview.tiles, undefined, { order, houseId: house, revision: state.tilesRevision });
      return preview.line;
    },
    onConfirm: send
  });
};
