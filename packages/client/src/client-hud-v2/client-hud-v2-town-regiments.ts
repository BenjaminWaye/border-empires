// The Regiments card (standing regiments MVP, staging only;
// docs/standing-regiments-plan.md), on the town screen and an AFC's Modules
// panel. Lists the regiments raised at this town or AFC: training or queued
// with time left, waiting with a Send button per muster flag of yours, or
// marching with time to arrival. Training itself is in Build ▸ Military
// (client-regiments-build-action.ts). Shown only once the server has said the
// feature is on.
import { REGIMENT_SIZE, REGIMENT_TRAIN_MS, homedRegimentCount, regimentHomeAt, regimentHomeIdleReason, regimentIsQueued, regimentMarchMs, regimentsAtTown, type RegimentState } from "@border-empires/shared";
import { ownFlagRegiments } from "../client-regiments/client-regiments-on-flag.js";
import { trainingNowText } from "../client-regiments/client-regiments-training-now.js";
import { clientRegiments } from "../client-regiments/client-regiments-state.js";
import { regimentTimeLeft } from "../client-regiments/client-regiments-time.js";
import { PENNANT, regimentBarHtml } from "../client-regiments/client-regiments-roster.js";
import { regimentDamage } from "../client-regiments/client-regiments-strength.js";
import type { ClientState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";
import type { HudV2Deps } from "./client-hud-v2-context.js";

const esc = (text: string): string => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const minutesLeft = (atMs: number | undefined, serverNowMs: number): string => regimentTimeLeft((atMs ?? serverNowMs) - serverNowMs);

type OwnFlag = { x: number; y: number; regiments: number };

const ownFlags = (state: Pick<ClientState, "tiles" | "me">): OwnFlag[] => {
  const flags: OwnFlag[] = [];
  for (const tile of state.tiles.values()) if (tile.muster && tile.muster.ownerId === state.me) flags.push({ x: tile.x, y: tile.y, regiments: tile.muster.regiments?.length ?? 0 });
  return flags;
};

const sendButtons = (regiment: RegimentState, flags: readonly OwnFlag[]): string => {
  if (flags.length === 0) return `<span class="v2t-stat-n">Raise a muster flag to send it</span>`;
  return flags
    .map((flag) => {
      const eta = regimentTimeLeft(regimentMarchMs(regiment.homeX, regiment.homeY, flag.x, flag.y));
      return `<button type="button" class="hud-v2-minor" data-v2-regiment-send="${esc(regiment.id)}" data-target-key="${flag.x},${flag.y}" title="March to the flag at (${flag.x}, ${flag.y}); it holds ${flag.regiments === 1 ? "1 regiment" : `${flag.regiments} regiments`}">Send to (${flag.x}, ${flag.y})<span class="hud-v2-minor-why">${eta}</span></button>`;
    })
    .join("");
};

const regimentRow = (regiment: RegimentState, here: readonly RegimentState[], flags: readonly OwnFlag[], serverNowMs: number): string => {
  if (regiment.status === "TRAINING") return `<span class="v2t-stat-n">${regimentIsQueued(regiment, here) ? "Queued" : "Training"} · ready in ${minutesLeft(regiment.readyAt, serverNowMs)}</span>`;
  // Each regiment's strength, and what it lost defending (owner 2026-12-23: "see the damage that each regiment has taken").
  const strength = regimentBarHtml(regiment);
  const left = regimentDamage(regiment) > 0 ? ` · ${Math.round(regiment.size)} of ${REGIMENT_SIZE}` : "";
  const hurt = regimentDamage(regiment) > 0 ? ` title="Lost in battle. It refills from your manpower while it waits here."` : "";
  if (regiment.status === "MARCHING") return `<span class="v2t-stat-n"${hurt}>${strength}Marching to (${regiment.targetX}, ${regiment.targetY}) · ${minutesLeft(regiment.arrivesAt, serverNowMs)}${left}</span>`;
  // A worn one refills from the pool at the training rate (sim regiment-refill.ts).
  const refill = regimentDamage(regiment) > 0 ? ` · refilling, full in ${minutesLeft(serverNowMs + (regimentDamage(regiment) / REGIMENT_SIZE) * REGIMENT_TRAIN_MS, serverNowMs)}` : "";
  return `<span class="v2t-stat-n"${hurt}>${strength}Ready${left}${refill}</span><span class="v2t-minor">${sendButtons(regiment, flags)}</span>`;
};

/** The card for one of your towns or AFCs; empty for any other tile or while the feature is off. */
export const townRegimentsCardHtml = (state: Pick<ClientState, "tiles" | "me">, town: Tile, nowMs = Date.now()): string => {
  const store = clientRegiments();
  const home = regimentHomeAt(town, state.me);
  if (!store || !home) return "";
  const capacity = home.capacity;
  const here = regimentsAtTown(store.regiments, town.x, town.y);
  // Regiments raised here that stand on a flag still take a place (they come home on Disband).
  const away = homedRegimentCount([], ownFlagRegiments(state), town.x, town.y);
  const serverNow = nowMs + store.clockOffsetMs;
  const hint = capacity <= 0 ? "Grow to a Town to raise regiments" : !home.active ? regimentHomeIdleReason(home.kind) : here.length === 0 ? "Train one in Build ▸ Military" : "";
  const flags = ownFlags(state);
  const rows = here.map((regiment) => regimentRow(regiment, here, flags, serverNow)).join("");
  return `<div class="v2t-stat v2t-plots v2t-regiments"><span class="v2t-stat-k">REGIMENTS</span><span class="v2t-stat-v">${here.length + away} of ${capacity}</span>${away > 0 ? `<span class="v2t-stat-n">${away} on ${away === 1 ? "a flag" : "flags"}</span>` : ""}${rows}${hint ? `<span class="v2t-stat-n">${esc(hint)}</span>` : ""}</div>`;
};

/**
 * The army waiting here, at the top of the town page: the way to what it can be sent at. Two players looked for theirs
 * in the town and found "not a word about the regiment standing in it" (six-player playtest 2027-01-01, pt-oldphone and
 * pt-warlord); the card among the town's figures is scrolled past on a phone.
 */
export const townArmyLinkHtml = (state: Pick<ClientState, "me">, town: Tile, nowMs = Date.now()): string => {
  const store = clientRegiments();
  if (!store || !regimentHomeAt(town, state.me)) return "";
  const ready = regimentsAtTown(store.regiments, town.x, town.y).filter((regiment) => regiment.status === "STATIONED").length;
  const training = trainingNowText(`${town.x},${town.y}`, nowMs);
  if (ready === 0 && !training) return "";
  return `<button type="button" class="v2t-army" data-hud-v2-open="regiments"><span>${PENNANT}${[ready > 0 ? `${ready} regiment${ready === 1 ? "" : "s"} here` : "", training].filter(Boolean).join(" · ")}</span><span>Where to ›</span></button>`;
};

/** Handles a Send press on the Regiments card; false when `target` isn't one. */
export const townRegimentsClick = (deps: Pick<HudV2Deps, "sendGameMessage">, target: Element): boolean => {
  const send = target.closest<HTMLButtonElement>("[data-v2-regiment-send]");
  if (send) {
    const regimentId = send.dataset.v2RegimentSend;
    const [x, y] = (send.dataset.targetKey ?? "").split(",").map(Number);
    if (regimentId && Number.isInteger(x) && Number.isInteger(y)) deps.sendGameMessage({ type: "SEND_REGIMENT", regimentId, x, y }, "Finish sign-in before sending regiments.");
    return true;
  }
  return false;
};
