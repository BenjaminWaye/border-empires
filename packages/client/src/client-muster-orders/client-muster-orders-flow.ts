// Orders for one of your flags, from the Flag menu: the Orders sheet to pick, then the confirm step that
// shows the order's effect on the map (client-muster-order-confirm.ts) before anything is sent. Back on the
// confirm step reopens the sheet with the same picks. Stay has nothing to show and is sent from the sheet.
import type { ClientState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";
import { advanceSupplyTradeNote } from "../client-supply-trade-attack-warning/client-supply-trade-attack-warning.js";
import { advanceSupplyTradeWarning, confirmSupplyTradeEnd, type SupplyTradeSheet } from "../client-flag-supply-trade-confirm/client-flag-supply-trade-confirm.js";
import { musterSiegeReason, ownTileSiegeAt } from "../client-muster-siege/client-muster-siege.js";
import { playerDisplayNameForOwnerFromState } from "../client-owner-name/client-owner-name.js";
import { showMusterOrdersSheet, type MusterOrderChoiceMade, type MusterOrdersSheetOptions } from "./client-muster-orders-sheet.js";
import { sendMusterOrders } from "./client-muster-orders-send.js";
import { housesInFlagReach } from "./client-muster-order-houses.js";
import { ORDER_PREVIEW_AFTER_SET_MS, orderPreview, orderPreviewTiles, setOrderPreview } from "./client-muster-order-preview.js";
import { hideMusterOrderConfirm, showMusterOrderConfirm, type MusterOrderConfirmOptions } from "./client-muster-order-confirm.js";
import { requestHudV2MapReveal } from "../client-hud-v2/client-hud-v2-map-reveal.js";

const ORDER_TITLES: Record<MusterOrderChoiceMade["order"], string> = { stay: "Stay", hold: "Hold the border", advance: "Clear nearby", towns: "Take towns", losses: "Inflict losses" };

/** The flag fields a choice stands for, so Back reopens the sheet with the same picks. */
const asFlagFields = (choice: MusterOrderChoiceMade): Pick<MusterOrdersSheetOptions, "mode" | "focus" | "focusOwnerId" | "commitManpower" | "spendCap"> => ({
  mode: choice.order === "stay" || choice.order === "hold" ? "HOLD" : "ADVANCE",
  focus: choice.order === "hold" ? "BORDER" : choice.order === "towns" ? "TOWNS" : choice.order === "losses" ? "LOSSES" : undefined,
  focusOwnerId: choice.order === "losses" ? choice.houseId : undefined,
  commitManpower: choice.commitManpower,
  spendCap: choice.spendCap
});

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
  showOrderConfirm?: ((options: MusterOrderConfirmOptions) => boolean) | undefined;
  renderHud?: (() => void) | undefined;
};

/** Opens the Orders sheet for the flag at (x, y); `picks` reopens it with an earlier choice (Back). */
export const openMusterOrders = (tile: Tile, x: number, y: number, deps: MusterOrdersFlowDeps, picks?: MusterOrderChoiceMade): void => {
  const muster = tile.muster;
  if (!muster) return;
  // A confirm bar left up for another flag would send that flag's orders under this flag's rings.
  hideMusterOrderConfirm();
  const { state } = deps;
  const now = Date.now();
  const siege = ownTileSiegeAt(state, x, y, now);
  const houses = housesInFlagReach(state, x, y, now);
  // Take towns already digging keeps its House (the server pins it on the flag as focusOwnerId).
  const previewHouse = (order: MusterOrderChoiceMade["order"] | undefined, houseId: string | undefined): string | undefined =>
    order === "towns" ? (muster.focus === "TOWNS" ? muster.focusOwnerId : undefined) : houseId;
  const houseNameOf = (id: string): string => houses.find((h) => h.id === id)?.name ?? playerDisplayNameForOwnerFromState(state, id) ?? "that House";
  // The sheet may have sat open while the flag was disbanded or lost: SET_MUSTER on a bare tile would
  // stage a new flag, so act only on a flag of ours still there.
  const flagStillOurs = (): boolean => {
    const current = state.tiles.get(`${x},${y}`)?.muster;
    if (current && current.ownerId === state.me) return true;
    setOrderPreview(state, []);
    deps.pushFeed(`The flag at (${x}, ${y}) is gone`, "combat", "warn");
    return false;
  };
  const send = (choice: MusterOrderChoiceMade): void => {
    if (!flagStillOurs()) return;
    // The confirm step's rings go; they come back for a few seconds once the orders are actually sent.
    setOrderPreview(state, []);
    sendMusterOrders(choice, x, y, houses, {
      sendGameMessage: deps.sendGameMessage,
      pushFeed: deps.pushFeed,
      // Attacking orders end supply trades with anyone in the flag's reach: confirm that first.
      confirmAttack: (proceed) => confirmSupplyTradeEnd(advanceSupplyTradeWarning(state, x, y), "Advance", proceed, deps.showSupplyTradeSheet),
      onAttackOrderSent: () => {
        // Keep the rings a few seconds after the orders go out, so the map shows what the flag will do.
        setOrderPreview(state, orderPreviewTiles(state, x, y, choice.order, previewHouse(choice.order, choice.houseId)), Date.now() + ORDER_PREVIEW_AFTER_SET_MS);
        deps.onAttackOrderSent();
      }
    });
  };
  const confirmStep = (choice: MusterOrderChoiceMade): void => {
    if (!flagStillOurs()) return;
    const preview = orderPreview(state, x, y, choice.order, previewHouse(choice.order, choice.houseId), houseNameOf);
    setOrderPreview(state, preview.tiles);
    // Bring the flag into view: the rings sit around it.
    state.camX = x;
    state.camY = y;
    state.camSubX = 0;
    state.camSubY = 0;
    // On a phone a HUD v2 screen or side panel may be over the map: close it so the rings show.
    requestHudV2MapReveal();
    deps.renderHud?.();
    const shown = (deps.showOrderConfirm ?? showMusterOrderConfirm)({
      title: `${ORDER_TITLES[choice.order]}${choice.order === "losses" && choice.houseId ? ` on ${houseNameOf(choice.houseId)}` : ""} · flag (${x}, ${y})`,
      line: preview.line,
      onConfirm: () => send(choice),
      onBack: () => {
        setOrderPreview(state, []);
        const current = state.tiles.get(`${x},${y}`);
        if (current?.muster && current.muster.ownerId === state.me) openMusterOrders(current, x, y, deps, choice);
      }
    });
    if (!shown) send(choice);
  };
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
    flagCap: deps.flagCap,
    spendCap: muster.spendCap,
    commitManpower: muster.commitManpower,
    ...(picks ? asFlagFields(picks) : {}),
    goLabel: (order) => (order === "stay" ? "Set orders" : "Preview on map"),
    // Ring what the picked order goes after on the map, in both renderers (client-muster-order-preview.ts).
    onPreview: (order, houseId) => setOrderPreview(state, orderPreviewTiles(state, x, y, order, previewHouse(order, houseId))),
    // Stay has no effect to show: it goes straight out. Every other order gets the confirm step.
    onConfirm: (choice) => (choice.order === "stay" ? send(choice) : confirmStep(choice))
  });
};
