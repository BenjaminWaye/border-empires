// A muster flag taken with its tile (apps/simulation/src/muster-capture/):
// the captor gains its manpower, the owner loses it. Each side gets a feed
// entry and a short-lived "+N" / "−N" label over the tile, drawn by both map
// renderers from `musterCaptureLabels` (2D: client-map-2d-muster-capture-labels.ts,
// 3D: syncMusterCaptureLabels in client-map-3d/client-map-3d-fx-cast-overlays.ts).
import { flagsFillFromRegimentsOnly } from "../client-regiments/client-regiments-flag-note.js";
import { noteArmyLost } from "../client-battle-banner/client-army-notice.js";
import { isPlanetaryDefenseOwnerId } from "../client-planetary-defense-style.js";
import { MUSTER_CAPTURED_MESSAGE_TYPE, MUSTER_LOST_MESSAGE_TYPE } from "@border-empires/shared";
import type { FeedEntry } from "../client-types.js";

export const MUSTER_CAPTURE_LABEL_MS = 5_000;
/** Bounded: a burst of captures keeps only the newest labels. */
export const MUSTER_CAPTURE_LABEL_MAX = 12;
export const MUSTER_CAPTURE_GAIN_COLOR = "#7fe08a";
export const MUSTER_CAPTURE_LOSS_COLOR = "#ff4a3d";

export type MusterCaptureLabel = {
  id: number;
  x: number;
  y: number;
  text: string;
  color: string;
  /** Signed manpower change for this player: the HUD orb pulses on it (client-hud-v2-orb-gain.ts). */
  delta: number;
  startedAt: number;
};

export type MusterCaptureLabelState = {
  musterCaptureLabels: MusterCaptureLabel[];
  musterCaptureLabelSeq: number;
};

export const createInitialMusterCaptureLabelState = (): MusterCaptureLabelState => ({
  musterCaptureLabels: [],
  musterCaptureLabelSeq: 0
});

export const pushMusterCaptureLabel = (state: MusterCaptureLabelState, label: Omit<MusterCaptureLabel, "id">): void => {
  state.musterCaptureLabelSeq += 1;
  state.musterCaptureLabels.push({ ...label, id: state.musterCaptureLabelSeq });
  if (state.musterCaptureLabels.length > MUSTER_CAPTURE_LABEL_MAX) state.musterCaptureLabels.splice(0, state.musterCaptureLabels.length - MUSTER_CAPTURE_LABEL_MAX);
};

/** Drops expired labels and returns the live ones. */
export const liveMusterCaptureLabels = (state: MusterCaptureLabelState, nowMs: number): readonly MusterCaptureLabel[] => {
  const labels = state.musterCaptureLabels;
  if (labels.length > 0 && nowMs - labels[0]!.startedAt >= MUSTER_CAPTURE_LABEL_MS) {
    state.musterCaptureLabels = labels.filter((label) => nowMs - label.startedAt < MUSTER_CAPTURE_LABEL_MS);
  }
  return state.musterCaptureLabels;
};

const isCount = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value) && value >= 0;
const isCoord = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);
const whole = (value: number): string => Math.round(value).toLocaleString("en-US");

/** "1 regiment destroyed, 2 fell back"; "" for a flag without regiments. */
const regimentsFate = (msg: Record<string, unknown>): string => {
  const destroyed = isCount(msg.regiments) ? msg.regiments : 0;
  const fellBack = isCount(msg.fellBack) ? msg.fellBack : 0;
  const unit = (n: number): string => `${n} regiment${n === 1 ? "" : "s"}`;
  return [destroyed > 0 && `${unit(destroyed)} destroyed`, fellBack > 0 && `${destroyed > 0 ? fellBack : unit(fellBack)} fell back`].filter(Boolean).join(", ");
};

/**
 * Applies MUSTER_CAPTURED / MUSTER_LOST. Returns true when `msg` was one of
 * them (even if malformed), so the network dispatcher stops there.
 */
export const handleMusterCaptureMessage = (
  msg: Record<string, unknown>,
  state: MusterCaptureLabelState & { playerNames: ReadonlyMap<string, string> },
  pushFeed: (entry: FeedEntry) => void,
  renderHud: () => void,
  nowMs: number = Date.now()
): boolean => {
  if (msg.type !== MUSTER_CAPTURED_MESSAGE_TYPE && msg.type !== MUSTER_LOST_MESSAGE_TYPE) return false;
  if (!isCoord(msg.x) || !isCoord(msg.y) || !isCount(msg.amount)) return true;
  const at = { focusX: msg.x, focusY: msg.y, actionLabel: "Center" };
  if (msg.type === MUSTER_CAPTURED_MESSAGE_TYPE) {
    const gained = isCount(msg.gained) ? msg.gained : msg.amount;
    const from = typeof msg.fromPlayerId === "string" ? state.playerNames.get(msg.fromPlayerId) : undefined;
    const destroyed = regimentsFate(msg);
    const gain = gained > 0 || !destroyed ? `+${whole(gained)} manpower` : "";
    const capped = gained < msg.amount ? ` (${whole(msg.amount)} on flag, at cap)` : "";
    pushMusterCaptureLabel(state, { x: msg.x, y: msg.y, text: gain || destroyed, color: MUSTER_CAPTURE_GAIN_COLOR, delta: gained, startedAt: nowMs });
    pushFeed({ title: "Muster flag captured", text: `${from ? `From ${from}` : "Captured"} at (${msg.x}, ${msg.y}): ${[gain && `${gain}${capped}`, destroyed].filter(Boolean).join(", ")}.`, type: "combat", severity: "success", at: nowMs, ...at });
  } else {
    const lost = isCount(msg.regiments) ? msg.regiments : 0;
    const by = typeof msg.byPlayerId === "string" ? state.playerNames.get(msg.byPlayerId) : undefined;
    const taker = typeof msg.byPlayerId === "string" && isPlanetaryDefenseOwnerId(msg.byPlayerId) ? "Insurgents" : by ?? "";
    noteArmyLost({ x: msg.x, y: msg.y, regiments: lost, fellBack: isCount(msg.fellBack) ? msg.fellBack : 0, by: taker, cutOff: msg.cutOff === true, purged: msg.purged === true }, nowMs);
    pushMusterCaptureLabel(state, { x: msg.x, y: msg.y, text: `−${whole(msg.amount)} manpower`, color: MUSTER_CAPTURE_LOSS_COLOR, delta: -msg.amount, startedAt: nowMs });
    const unit = flagsFillFromRegimentsOnly() ? "regiment strength" : "manpower";
    const fate = regimentsFate(msg);
    pushFeed({ title: "Muster flag lost", text: `${msg.purged === true ? "Aether Purge" : msg.cutOff === true ? "Cut off" : "Taken"}${taker ? ` by ${taker}` : ""} at (${msg.x}, ${msg.y}): −${whole(msg.amount)} ${unit}${fate ? `, ${fate}` : ""}.`, type: "combat", severity: "warn", at: nowMs, ...at });
  }
  renderHud();
  return true;
};
