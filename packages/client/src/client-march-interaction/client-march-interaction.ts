// Makes March To interactive:
//   - while a March To target is being picked, a banner says what to do (tap
//     the tile to march to, with a Cancel) and an arrow follows the pointer
//     from the flag, showing the distance and when it is too far;
//   - a marching flag's destination can be dragged to a new tile: press on
//     the march target, drag, release, and the flag re-targets (no effort
//     sheet; its committed effort is kept by the server -- only the
//     supply-trade confirm when the new target is a trade partner's).
// Both draw through state.arrowGesture, which the 2D (client-runtime-loop.ts)
// and true-3D (client-map-3d-arrow-overlay.ts) renderers already read every
// frame, so the preview shows in either renderer.

import { nearestRivalText, rivalStage } from "../client-regiments/client-regiments-rival.js";
import { confirmProtectionEnd } from "../client-newcomer-protection/client-newcomer-protection-confirm.js";
import { showBreakPactSheet } from "../client-break-pact-sheet/client-break-pact-sheet.js";
import { MUSTER_MARCH_MAX_DISTANCE_TILES, musterMarchDistanceTiles, musterMarchTooFarAdvice } from "@border-empires/shared";
import { houseDirections } from "../client-ai-envoy/client-ai-envoy-contact.js";
import type { ClientState } from "../client-state/client-state.js";
import { supplyTradeAttackWarningText, type SupplyWarningState } from "../client-supply-trade-attack-warning/client-supply-trade-attack-warning.js";
import { confirmSupplyTradeEnd, type SupplyTradeSheet } from "../client-flag-supply-trade-confirm/client-flag-supply-trade-confirm.js";
import { canMoveArmy } from "../client-army-move/client-army-move.js";
import { findMarchOriginsForTarget } from "../client-muster-march-targeting.js";
import { marchTargetsCached, marchTargetsHtml, unreachableTargetText, type MarchTarget, type MarchTargetsState } from "../client-march-targets/client-march-targets.js";
import { requestTargetOdds, targetOddsText } from "../client-march-targets/client-target-odds.js";
import { marchArrivalText } from "../client-march-arrival/client-march-arrival.js";
import "../client-march-targets/client-march-targets.css";
import { musterSiegeReason, ownTileSiegeAt } from "../client-muster-siege/client-muster-siege.js";

type MarchState = Partial<Pick<ClientState, "attackPreviewCacheByKey" | "domainIds">> & Pick<ClientState, "tiles" | "me" | "hover" | "musterMarchTargeting" | "marchOriginPicking" | "scoutDronePicking" | "arrowGesture" | "pendingArrowGestureConfirm" | "incomingAttacksByTile"> &
  SupplyWarningState & MarchTargetsState;
type Point = { x: number; y: number };

/** The odds count every regiment and home, too much for each frame. */
const LIST_REFRESH_MS = 250;
let listHtml: { key: string; at: number; html: string } | undefined;

export type MarchInteractionDeps = {
  state: MarchState;
  sendGameMessage: (payload: unknown) => boolean;
  renderHud: () => void;
  /** One of the banner's targets was tapped: the same as tapping its tile. */
  pickTarget?: (x: number, y: number) => void;
  /** Test seam for the supply-trade confirm; defaults to the break-pact sheet. */
  showSupplyTradeSheet?: SupplyTradeSheet;
};

export const MARCH_HINT_ID = "march-targeting-hint";
const NOTICE_MS = 4_000;
/** Screen pixels the pointer must travel before a press on a march target becomes a drag (a shaky tap never moves a march). */
export const MARCH_DRAG_SLOP_PX = 12;

let deps: MarchInteractionDeps | undefined;
let drag: { origin: Point; from: Point; current: Point; pressAt: Point; dragging: boolean } | undefined;
/** True while the arrow on screen is this module's preview (so it can clear it again). */
let previewShown = false;
let notice: { text: string; until: number } | undefined;
let hintVisible = false;

const same = (a: Point, b: Point): boolean => a.x === b.x && a.y === b.y;

/** Places the flag being sent could go; none while a tile is being dragged or confirmed. */
const offeredTargets = (state: MarchState, nowMs: number): MarchTarget[] => {
  const t = state.musterMarchTargeting;
  return !drag && t.active && !state.pendingArrowGestureConfirm ? marchTargetsCached(state, { x: t.originX, y: t.originY }, nowMs) : [];
};

/** With nobody to attack (a town nobody holds is no enemy): a stage of the way to the nearest rival, offered as a row of its own. */
const offeredStage = (state: MarchState, nowMs: number): MarchTarget[] => {
  const t = state.musterMarchTargeting;
  if (drag || !t.active || state.pendingArrowGestureConfirm || offeredTargets(state, nowMs).some(({ x, y }) => state.tiles.get(`${x},${y}`)?.ownerId)) return [];
  const from = { x: t.originX, y: t.originY };
  const stage = rivalStage(state, from);
  return stage ? [{ x: stage.x, y: stage.y, tiles: stage.tiles, whole: stage.whole, label: `Towards ${stage.name}`, arrival: marchArrivalText(state, from, stage, nowMs) }] : [];
};

/** Houses the banner names when no enemy is in sight. */
const HOUSES_TOLD_MAX = 2;
/**
 * What the player's envoys already said about unseen rivals: "House Umberly lies to the west." A flag 10 tiles from a
 * rival's border read "No enemy in sight" and the player gave up on finding one (six-player playtest 2026-12-30, pt-oldphone).
 */
const toldDirections = (state: MarchState): string => {
  const nearest = nearestRivalText(state, "town");
  if (nearest) return ` Nearest rival: ${nearest}.`;
  const told = houseDirections().filter(([id]) => state.playerNames.has(id) && !state.allies?.includes(id));
  return told.slice(0, HOUSES_TOLD_MAX).map(([id, direction]) => ` ${state.playerNames.get(id)} lies to the ${direction}.`).join("");
};

/** Banner text for the current targeting state, or undefined when nothing is being targeted. */
export const marchHintText = (state: MarchState, nowMs: number, dragging = drag): string | undefined => {
  if (notice && notice.until > nowMs) return notice.text;
  if (dragging) {
    const tiles = musterMarchDistanceTiles(dragging.origin.x, dragging.origin.y, dragging.current.x, dragging.current.y);
    return `Release to march to (${dragging.current.x}, ${dragging.current.y}) · ${tiles} tiles${tiles > MUSTER_MARCH_MAX_DISTANCE_TILES ? " · too far" : ""}`;
  }
  const t = state.musterMarchTargeting;
  if (!t.active || state.pendingArrowGestureConfirm) return undefined;
  const targets = offeredTargets(state, nowMs);
  const army = canMoveArmy(state, { x: t.originX, y: t.originY });
  if (targets.length > 0) return army ? "Pick a target, or tap your own land to move there" : "Pick a target, or tap a tile";
  if (offeredStage(state, nowMs).length > 0 && !unreachableTargetText(state, { x: t.originX, y: t.originY }, nowMs)) return "No enemy in sight. March that way, or tap a tile";
  const head = `${unreachableTargetText(state, { x: t.originX, y: t.originY }, nowMs) || `No enemy in sight within ${MUSTER_MARCH_MAX_DISTANCE_TILES} tiles.`}${toldDirections(state)} Tap a tile to march the flag at (${t.originX}, ${t.originY}) there${army ? ", or your own land to move the army" : ""}`;
  const hover = state.hover;
  if (!hover || (hover.x === t.originX && hover.y === t.originY)) return head;
  const tiles = musterMarchDistanceTiles(t.originX, t.originY, hover.x, hover.y);
  return `${head} · (${hover.x}, ${hover.y}) is ${tiles} tiles${tiles > MUSTER_MARCH_MAX_DISTANCE_TILES ? ", too far" : ""}`;
};

const hintEl = (): HTMLElement | null => {
  if (typeof document === "undefined") return null;
  let el = document.getElementById(MARCH_HINT_ID);
  if (el) return el;
  el = document.createElement("div");
  el.id = MARCH_HINT_ID;
  el.setAttribute("role", "status");
  el.style.cssText =
    "position:fixed;left:50%;top:72px;transform:translateX(-50%);z-index:60;display:none;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px;" +
    "padding:10px 14px;border-radius:10px;background:rgba(20,18,12,0.92);border:1px solid #ffd54a;color:#fff3c4;" +
    "font:600 14px/1.3 var(--sp-font-body);box-shadow:0 6px 18px rgba(0,0,0,0.45);max-width:calc(100vw - 32px)" +
    // A fixed box at left:50% shrinks to fit the half of the screen right of its left edge, so on a 375px phone
    // the text wrapped one or two words a line (first-15 round 2). Size to the text, capped at the screen.
    ";width:max-content;box-sizing:border-box";
  el.innerHTML = `<span data-march-hint-text></span><button type="button" data-march-hint-cancel class="v2s-btn">Cancel</button><div class="march-targets" data-march-targets></div>`;
  el.querySelector("[data-march-hint-cancel]")?.addEventListener("click", cancelMarchTargeting);
  el.querySelector("[data-march-targets]")?.addEventListener("click", (event) => {
    const key = (event.target as Element).closest<HTMLElement>("[data-march-target]")?.dataset.marchTarget;
    const [x, y] = (key ?? "").split(",").map(Number);
    if (key && Number.isInteger(x) && Number.isInteger(y)) deps?.pickTarget?.(x!, y!);
  });
  document.body.appendChild(el);
  return el;
};

/** Opens the march sheet for the flag at `origin` and that target, as picking it on the banner does. */
export const openMarchTo = (origin: Point, target: Point): void => {
  if (!deps?.pickTarget) return;
  Object.assign(deps.state.musterMarchTargeting, { active: true, originX: origin.x, originY: origin.y });
  deps.pickTarget(target.x, target.y);
};

/** Stops picking a march target (the banner's Cancel). */
export const cancelMarchTargeting = (): void => {
  if (!deps) return;
  const { state } = deps;
  state.musterMarchTargeting.active = false;
  if (previewShown && !state.pendingArrowGestureConfirm) state.arrowGesture = undefined;
  previewShown = false;
  notice = undefined;
  deps.renderHud();
};

/** Per-frame: the pointer-following arrow while targeting, and the banner. */
export const syncMarchInteraction = (nowMs: number): void => {
  if (!deps) return;
  const { state } = deps;
  const t = state.musterMarchTargeting;
  if (!drag && t.active && !state.pendingArrowGestureConfirm) {
    const origin = { x: t.originX, y: t.originY };
    const hover = state.hover;
    const target = hover && !same(hover, origin) ? hover : undefined;
    const current = state.arrowGesture;
    if (!target) {
      if (previewShown) state.arrowGesture = undefined;
    } else if (!current || !same(current.target, target) || !same(current.origin, origin)) {
      state.arrowGesture = { origin, target: { x: target.x, y: target.y } };
    }
    previewShown = Boolean(target);
  } else if (previewShown && !drag) {
    if (!state.pendingArrowGestureConfirm) state.arrowGesture = undefined;
    previewShown = false;
  }
  const text = marchHintText(state, nowMs);
  // Nothing to show and already hidden: no DOM work this frame.
  if (!text && !hintVisible) return;
  const el = hintEl();
  if (!el) return;
  hintVisible = Boolean(text);
  const textEl = el.querySelector<HTMLElement>("[data-march-hint-text]");
  if (textEl && textEl.textContent !== (text ?? "")) textEl.textContent = text ?? "";
  // Rewritten only when it changed, so a target never moves under a finger.
  const list = el.querySelector<HTMLElement>("[data-march-targets]");
  const offered = offeredTargets(state, nowMs);
  const from = { x: t.originX, y: t.originY };
  requestTargetOdds(from, offered, deps.sendGameMessage, nowMs);
  const rows = [...offered, ...offeredStage(state, nowMs)];
  const listKey = `${from.x},${from.y}>${rows.map((target) => `${target.x},${target.y}`).join("|")}`;
  if (listHtml?.key !== listKey || Math.abs(nowMs - listHtml.at) >= LIST_REFRESH_MS) {
    listHtml = { key: listKey, at: nowMs, html: marchTargetsHtml(rows, (target) => (offered.length > 0 ? targetOddsText(state, from, target, nowMs) : "")) };
  }
  const { html } = listHtml;
  if (list && list.dataset.html !== html) {
    list.dataset.html = html;
    list.innerHTML = html;
  }
  const cancel = el.querySelector<HTMLElement>("[data-march-hint-cancel]");
  if (cancel) cancel.style.display = t.active && !drag ? "" : "none";
  el.style.display = text ? "flex" : "none";
};

/**
 * Press on a tile one of your flags is marching to: start dragging that march's destination. Returns true when
 * the press started a drag (the map then must not pan or box-select).
 */
const beginDrag = (x: number, y: number, clientX: number, clientY: number): boolean => {
  if (!deps) return false;
  const { state } = deps;
  // A press while picking where to send the scout drone is a pan or a pick, never a march re-target.
  if (state.musterMarchTargeting.active || state.marchOriginPicking.active || state.scoutDronePicking.active || state.pendingArrowGestureConfirm) return false;
  const origin = findMarchOriginsForTarget(state, x, y)[0];
  if (!origin) return false;
  drag = { origin: { x: origin.originX, y: origin.originY }, from: { x, y }, current: { x, y }, pressAt: { x: clientX, y: clientY }, dragging: false };
  state.arrowGesture = { origin: drag.origin, target: { x, y } };
  return true;
};

const moveDrag = (x: number, y: number, clientX: number, clientY: number): boolean => {
  if (!drag || !deps) return false;
  if (!drag.dragging) drag.dragging = Math.hypot(clientX - drag.pressAt.x, clientY - drag.pressAt.y) > MARCH_DRAG_SLOP_PX;
  if (drag.dragging && (drag.current.x !== x || drag.current.y !== y)) {
    drag.current = { x, y };
    deps.state.arrowGesture = { origin: drag.origin, target: { x, y } };
  }
  return true;
};

/** "moved": the march was re-targeted (or refused), so the release is not a tile click; "none": no drag happened. */
const endDrag = (nowMs = Date.now()): "moved" | "tap" | "none" => {
  if (!drag || !deps) return "none";
  const done = drag;
  drag = undefined;
  deps.state.arrowGesture = undefined;
  if (same(done.current, done.from)) return "tap";
  if (same(done.current, done.origin)) {
    notice = { text: "Drag the march target onto another tile to move it.", until: nowMs + NOTICE_MS };
    return "moved";
  }
  const siege = ownTileSiegeAt(deps.state, done.origin.x, done.origin.y, nowMs);
  if (siege) {
    notice = { text: `${musterSiegeReason(siege, nowMs)}. The march keeps its old target.`, until: nowMs + NOTICE_MS };
    return "moved";
  }
  const tooFar = musterMarchTooFarAdvice(musterMarchDistanceTiles(done.origin.x, done.origin.y, done.current.x, done.current.y));
  if (tooFar) {
    notice = { text: `Too far: marches reach up to ${MUSTER_MARCH_MAX_DISTANCE_TILES} tiles. The march keeps its old target.`, until: nowMs + NOTICE_MS };
    return "moved";
  }
  // Re-targeting onto a trade partner's tile ends those trades: confirm first, like March To.
  const { state, sendGameMessage, renderHud, showSupplyTradeSheet = showBreakPactSheet } = deps;
  const targetOwner = state.tiles.get(`${done.current.x},${done.current.y}`)?.ownerId;
  const warning = supplyTradeAttackWarningText(state, targetOwner);
  let asked = Boolean(warning);
  const show: typeof showSupplyTradeSheet = (options) => {
    asked = true;
    return showSupplyTradeSheet(options);
  };
  const march = (): void => {
    const at = asked ? Date.now() : nowMs;
    const sent = sendGameMessage({ type: "SET_MUSTER", x: done.origin.x, y: done.origin.y, mode: "MARCH", targetX: done.current.x, targetY: done.current.y });
    notice = sent
      ? { text: `Marching to (${done.current.x}, ${done.current.y}).`, until: at + 2_000 }
      : { text: "Not connected: the march keeps its old target.", until: at + NOTICE_MS };
    renderHud();
  };
  confirmSupplyTradeEnd(warning, "March", () => confirmProtectionEnd(state, [targetOwner], "March", march, show), show);
  return "moved";
};

const cancelDrag = (): void => {
  if (!drag || !deps) return;
  drag = undefined;
  deps.state.arrowGesture = undefined;
};

/** Hooks the map input calls; no-ops until installMarchInteraction has run. */
export const marchTargetDrag = { begin: beginDrag, move: moveDrag, end: endDrag, cancel: cancelDrag, active: (): boolean => drag !== undefined };

export const installMarchInteraction = (next: MarchInteractionDeps): void => {
  const first = deps === undefined;
  deps = next;
  if (!first || typeof requestAnimationFrame === "undefined") return;
  const frame = (): void => {
    syncMarchInteraction(Date.now());
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
};

/** Test seam: forget installed deps and any drag in progress. */
export const resetMarchInteractionForTest = (): void => {
  deps = undefined;
  drag = undefined;
  previewShown = false;
  notice = undefined;
  hintVisible = false;
};
