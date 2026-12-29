// The armed-targeting card (#targeting-overlay) shown while a map pick is
// waiting for a tap: Aether Wall, the other Crystal abilities, and Send scout
// drone from an AFC's menu (client-scout-drone/client-scout-drone-picking.ts).
// Each card has a Cancel button; Escape cancels too (client-map-input.ts).
// Scout flights use the bottom slot instead: dock, flight pill, report card (client-scout-drone-hud.ts).
import type { ClientState } from "../client-state/client-state.js";
import { renderScoutDroneHud } from "../client-scout-drone/client-scout-drone-hud.js";
import { focusCameraOnTile } from "../client-activity-dashboard/client-activity-dashboard-center.js";
import { bindWorldbreakerCard, worldbreakerCardHtml } from "../client-worldbreaker-targets/client-worldbreaker-target-card.js";

export type TargetingOverlayDeps = {
  crystalTargetingTone: (ability: ClientState["crystalTargeting"]["ability"]) => string;
  crystalTargetingTitle: (ability: ClientState["crystalTargeting"]["ability"]) => string;
  clearCrystalTargeting: () => void;
  keyFor: (x: number, y: number) => string;
  parseKey: (key: string) => { x: number; y: number };
  rerender: () => void;
  /** Sends the planned scout flight (the dock's Go). */
  send?: (payload: unknown) => boolean;
  /** Frames a tile: the scout flight pill and report card (client-scout-drone-hud.ts). */
  camera?: { wrapX: (x: number) => number; wrapY: (y: number) => number; requestViewRefresh: () => void };
  /** Casts the armed ability on the selected tile (the Worldbreaker Shot's Fire button). */
  fire?: () => boolean;
};

export const renderTargetingOverlay = (state: ClientState, overlayEl: HTMLElement, deps: TargetingOverlayDeps): void => {
  const camera = deps.camera;
  renderScoutDroneHud(state, { send: deps.send ?? (() => false), rerender: deps.rerender, focus: (x, y, options) => {
    if (!camera) return;
    const selected = state.selected;
    focusCameraOnTile(state, x, y, camera);
    if (options?.select === false) state.selected = selected;
  } });
  // The card takes the phone's bottom slot: whatever else stands there steps aside (client-steampunk-settings-style.css).
  overlayEl.ownerDocument.body.classList.toggle("targeting-armed", state.aetherWallTargeting.active || state.crystalTargeting.active);
  const { crystalTargetingTone, crystalTargetingTitle, clearCrystalTargeting, keyFor, parseKey } = deps;
  if (state.aetherWallTargeting.active) {
    const status = state.selected ? `Origin ${state.selected.x}, ${state.selected.y}` : `Valid origins in view: ${state.aetherWallTargeting.validOrigins.size}`;
    overlayEl.innerHTML = `
      <div class="targeting-card tone-amber">
        <div class="targeting-kicker">Crystal Action Armed</div>
        <div class="targeting-title">Aether Wall</div>
        <div class="targeting-detail">Select one of your garrisoned border tiles, then cast. If more than one facing is valid, tap one of the glowing map arrows.</div>
        <div class="targeting-status">${status}</div>
        <button id="targeting-cancel" class="targeting-cancel-btn" type="button">Cancel</button>
      </div>
    `;
    overlayEl.style.display = "block";
    const cancelBtn = overlayEl.querySelector("#targeting-cancel") as HTMLButtonElement | null;
    if (cancelBtn) {
      cancelBtn.onclick = () => {
        clearCrystalTargeting();
        deps.rerender();
      };
    }
  } else if (state.crystalTargeting.active) {
    const ability = state.crystalTargeting.ability;
    const selectedKey = state.selected ? keyFor(state.selected.x, state.selected.y) : "";
    const selectedOriginKey = selectedKey ? state.crystalTargeting.originByTarget.get(selectedKey) : undefined;
    const selectedOrigin = selectedOriginKey ? parseKey(selectedOriginKey) : undefined;
    const validCount = state.crystalTargeting.validTargets.size;
    const detail =
      ability === "aether_bridge"
        ? "Pick a coastal land tile. This links the nearest garrisoned coast and opens a temporary sea lane. Enemy land glowing red inside a red outline is shielded by an Aether Tower and can't be landed on."
        : ability === "siphon"
          ? "Pick an enemy town or resource tile. One of your Aether Towers drains the 3x3 around it (resource slots move to you) until you cancel it from that tower. Land glowing red inside a red outline is shielded by an enemy Aether Tower and can't be siphoned."
          : ability === "sovereign_siege_engine_strike"
            ? "Step through the best targets or tap any enemy tile (fogged land works too), then Fire. The 3x3 crater destroys every building and takes 5 million people from every town, destroying any it empties. Your own and allied land is spared."
            : "Pick a highlighted target tile.";
    const worldbreaker = ability === "sovereign_siege_engine_strike";
    if (worldbreaker && state.crystalTargeting.focusPending && camera && state.selected) {
      // A ranked pick (armed, or Prev/Next): frame it so the player sees what they are about to hit.
      state.crystalTargeting.focusPending = false;
      focusCameraOnTile(state, state.selected.x, state.selected.y, camera);
    }
    const status = selectedOrigin
      ? `Origin ${selectedOrigin.x}, ${selectedOrigin.y} → Target ${state.selected?.x}, ${state.selected?.y}`
      : `Valid targets in view: ${validCount}`;
    overlayEl.innerHTML = `
      <div class="targeting-card tone-${crystalTargetingTone(ability)}">
        <div class="targeting-kicker">Crystal Action Armed</div>
        <div class="targeting-title">${crystalTargetingTitle(ability)}</div>
        <div class="targeting-detail">${detail}</div>
        ${worldbreaker ? worldbreakerCardHtml(state, keyFor) : `<div class="targeting-status">${status}</div>`}
        <button id="targeting-cancel" class="targeting-cancel-btn" type="button">Cancel</button>
      </div>
    `;
    overlayEl.style.display = "block";
    if (worldbreaker) bindWorldbreakerCard(overlayEl, state, { keyFor, rerender: deps.rerender, fire: deps.fire });
    const cancelBtn = overlayEl.querySelector("#targeting-cancel") as HTMLButtonElement | null;
    if (cancelBtn) {
      cancelBtn.onclick = () => {
        clearCrystalTargeting();
        deps.rerender();
      };
    }
  } else if (state.scoutDronePicking.active) {
    // Planning a scout flight: the dock at the bottom of the screen replaces the card.
    overlayEl.style.display = "none";
    overlayEl.innerHTML = "";
  } else {
    overlayEl.style.display = "none";
    overlayEl.innerHTML = "";
  }
};
