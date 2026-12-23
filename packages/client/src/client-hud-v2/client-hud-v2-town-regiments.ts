// The Regiments card (standing regiments MVP, staging only;
// docs/standing-regiments-plan.md), on the town screen and an AFC's Modules
// panel. Lists the regiments raised at this town or AFC:
// training with time left, waiting with a Send button per muster flag of
// yours, or marching with time to arrival. Train spends REGIMENT_SIZE
// manpower. Shown only once the server has said the feature is on.
import { REGIMENT_SIZE, REGIMENT_TRAIN_MS, regimentHomeAt, regimentMarchMs, regimentsAtTown, type RegimentState } from "@border-empires/shared";
import { clientRegiments } from "../client-regiments/client-regiments-state.js";
import type { ClientState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";
import type { HudV2Deps } from "./client-hud-v2-context.js";

const trainLabel = `${Math.max(1, Math.round(REGIMENT_TRAIN_MS / 60_000))} min`;
const esc = (text: string): string => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const minutesLeft = (atMs: number | undefined, serverNowMs: number): string => {
  const min = Math.max(0, Math.ceil(((atMs ?? serverNowMs) - serverNowMs) / 60_000));
  return min <= 1 ? "under 1 min" : `${min} min`;
};

type OwnFlag = { x: number; y: number; amount: number };

const ownFlags = (state: Pick<ClientState, "tiles" | "me">): OwnFlag[] => {
  const flags: OwnFlag[] = [];
  for (const tile of state.tiles.values()) if (tile.muster && tile.muster.ownerId === state.me) flags.push({ x: tile.x, y: tile.y, amount: Math.round(tile.muster.amount) });
  return flags;
};

const sendButtons = (regiment: RegimentState, flags: readonly OwnFlag[]): string => {
  if (flags.length === 0) return `<span class="v2t-stat-n">Raise a muster flag to send it</span>`;
  return flags
    .map((flag) => {
      const eta = Math.round(regimentMarchMs(regiment.homeX, regiment.homeY, flag.x, flag.y) / 60_000);
      return `<button type="button" class="hud-v2-minor" data-v2-regiment-send="${esc(regiment.id)}" data-target-key="${flag.x},${flag.y}" title="March to the flag at (${flag.x}, ${flag.y}); it holds ${flag.amount}">Send to (${flag.x}, ${flag.y})<span class="hud-v2-minor-why">${eta} min</span></button>`;
    })
    .join("");
};

const regimentRow = (regiment: RegimentState, flags: readonly OwnFlag[], serverNowMs: number): string => {
  if (regiment.status === "TRAINING") return `<span class="v2t-stat-n">Training · ready in ${minutesLeft(regiment.readyAt, serverNowMs)}</span>`;
  if (regiment.status === "MARCHING") return `<span class="v2t-stat-n">Marching to (${regiment.targetX}, ${regiment.targetY}) · ${minutesLeft(regiment.arrivesAt, serverNowMs)}</span>`;
  return `<span class="v2t-stat-n">Ready · ${regiment.size} manpower</span><span class="v2t-minor">${sendButtons(regiment, flags)}</span>`;
};

/** The card for one of your towns or AFCs; empty for any other tile or while the feature is off. */
export const townRegimentsCardHtml = (state: Pick<ClientState, "tiles" | "me" | "manpower">, town: Tile, nowMs = Date.now()): string => {
  const store = clientRegiments();
  const home = regimentHomeAt(town, state.me);
  if (!store || !home) return "";
  const capacity = home.capacity;
  const here = regimentsAtTown(store.regiments, town.x, town.y);
  const serverNow = nowMs + store.clockOffsetMs;
  const training = here.some((regiment) => regiment.status === "TRAINING");
  const why =
    capacity <= 0 ? "Grow to a Town to raise regiments"
    : here.length >= capacity ? (home.kind === "afc" ? "AFC is full" : "Town is full")
    : !home.active ? "AFC is inactive"
    : training ? "Already training one"
    : state.manpower < REGIMENT_SIZE ? `Needs ${REGIMENT_SIZE} manpower`
    : "";
  const train = capacity > 0
    ? `<button type="button" class="hud-v2-minor${why ? " hud-v2-minor-off" : ""}" data-v2-regiment-train="${town.x},${town.y}"${why ? " disabled" : ""} title="${esc(why || `Train a regiment: ${REGIMENT_SIZE} manpower, ${trainLabel}`)}">Train regiment<span class="hud-v2-minor-why">${esc(why || `${REGIMENT_SIZE} manpower · ${trainLabel}`)}</span></button>`
    : `<span class="v2t-stat-n">${esc(why)}</span>`;
  const flags = ownFlags(state);
  const rows = here.map((regiment) => regimentRow(regiment, flags, serverNow)).join("");
  return `<div class="v2t-stat v2t-plots v2t-regiments"><span class="v2t-stat-k">REGIMENTS</span><span class="v2t-stat-v">${here.length} of ${capacity}</span>${rows}<span class="v2t-minor">${train}</span></div>`;
};

/** Handles a Train or Send press on the Regiments card; false when `target` is neither. */
export const townRegimentsClick = (deps: Pick<HudV2Deps, "sendGameMessage">, target: Element): boolean => {
  const train = target.closest<HTMLButtonElement>("[data-v2-regiment-train]");
  if (train) {
    const [x, y] = (train.dataset.v2RegimentTrain ?? "").split(",").map(Number);
    // No local change: the card updates from the server's REGIMENTS push, and a refusal arrives as an ERROR.
    if (!train.disabled && Number.isInteger(x) && Number.isInteger(y)) deps.sendGameMessage({ type: "TRAIN_REGIMENT", x, y }, "Finish sign-in before training regiments.");
    return true;
  }
  const send = target.closest<HTMLButtonElement>("[data-v2-regiment-send]");
  if (send) {
    const regimentId = send.dataset.v2RegimentSend;
    const [x, y] = (send.dataset.targetKey ?? "").split(",").map(Number);
    if (regimentId && Number.isInteger(x) && Number.isInteger(y)) deps.sendGameMessage({ type: "SEND_REGIMENT", regimentId, x, y }, "Finish sign-in before sending regiments.");
    return true;
  }
  return false;
};
