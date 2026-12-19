// The Worldbreaker Shot's part of the armed-targeting card: which ranked target is picked,
// what its crater does, Prev/Next to step through the best targets and a Fire button,
// so the shot never depends on finding (and tapping exactly) the right tile on a phone.
import type { ClientState } from "../client-state/client-state.js";
import { stepWorldbreakerTarget } from "./client-worldbreaker-targeting.js";
import { worldbreakerTargetSummary } from "./client-worldbreaker-targets.js";
import "./client-worldbreaker-target-card.css";

const esc = (text: string): string => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

type CardState = Pick<ClientState, "selected" | "crystalTargeting">;

/** The picked tile, when it is a valid aim point. */
const pickedKey = (state: CardState, keyFor: (x: number, y: number) => string): string | undefined => {
  const key = state.selected ? keyFor(state.selected.x, state.selected.y) : undefined;
  return key && state.crystalTargeting.validTargets.has(key) ? key : undefined;
};

export const worldbreakerCardHtml = (state: CardState, keyFor: (x: number, y: number) => string): string => {
  const { ranked, rankIndex } = state.crystalTargeting;
  const key = pickedKey(state, keyFor);
  const current = ranked[rankIndex];
  const onRanked = current !== undefined && key === current.key;
  const status = onRanked
    ? `Target ${rankIndex + 1} of ${ranked.length}: ${esc(worldbreakerTargetSummary(current))}`
    : key
      ? `Target ${esc(key.replace(",", ", "))} (your pick)`
      : ranked.length > 0 ? "Tap a highlighted tile or step through the best targets." : "No high-value targets in sight: tap a highlighted tile.";
  const stepper = ranked.length > 1
    ? `<div class="targeting-stepper"><button id="targeting-prev" class="targeting-cancel-btn" type="button" aria-label="Previous target">◀ Prev</button><button id="targeting-next" class="targeting-cancel-btn" type="button" aria-label="Next target">Next ▶</button></div>`
    : "";
  const fire = `<button id="targeting-fire" class="targeting-fire-btn" type="button"${key ? "" : " disabled"}>Fire</button>`;
  return `<div class="targeting-status">${status}</div>${stepper}${fire}`;
};

export const bindWorldbreakerCard = (
  overlayEl: HTMLElement,
  state: CardState,
  deps: { keyFor: (x: number, y: number) => string; rerender: () => void; fire?: (() => boolean) | undefined }
): void => {
  const step = (by: 1 | -1) => () => {
    stepWorldbreakerTarget(state, by);
    deps.rerender();
  };
  const prev = overlayEl.querySelector<HTMLButtonElement>("#targeting-prev");
  const next = overlayEl.querySelector<HTMLButtonElement>("#targeting-next");
  const fire = overlayEl.querySelector<HTMLButtonElement>("#targeting-fire");
  if (prev) prev.onclick = step(-1);
  if (next) next.onclick = step(1);
  if (fire) {
    fire.onclick = () => {
      if (!pickedKey(state, deps.keyFor) || !deps.fire) return;
      deps.fire();
      deps.rerender();
    };
  }
};
