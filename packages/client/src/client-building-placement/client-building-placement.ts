import { landmarkConstructionBlocker, structureDisplayName } from "@border-empires/shared";
import { canBuildPlacementStructure } from "../client-structure-effects/client-structure-effects.js";
import type { ClientState } from "../client-state/client-state.js";
import type { OptimisticStructureKind, Tile } from "../client-types.js";
import { isValidAfcLandingTile } from "../client-afc-actions.js";
import { afcLandingBlockerText, afcLandingWarningText, clientAfcLandingPlan } from "../client-afc-landing-plan/client-afc-landing-plan.js";
import { afcCallDownChargesForState, afcCallDownPlacementCopy, afcCallDownProblemForTile } from "../client-afc-call-down/client-afc-call-down.js";
import { offerBesideTileSheet } from "../client-tile-interaction/client-tile-interaction.js";
import type { TapConfirmButton } from "../client-tap-confirm-button/client-tap-confirm-button.js";
import { isRelayBeaconPlacementTarget, relayBeaconPlacementCostLabel } from "../client-relay-beacon-placement/client-relay-beacon-placement.js";
import { firstSightCostKey, setFirstSight } from "../client-hud-explain/client-hud-explain-terms.js";
import { beaconNewReachLabel, beaconReachExpansionCached, resetBeaconExpansionClock } from "../client-beacon-reach-expansion/client-beacon-reach-expansion.js";

type PlacedStructureType = "HYDROWORKS" | "RELAY_BEACON";

export type BuildingPlacementFlowDeps = {
  keyFor: (x: number, y: number) => string;
  pushFeed: (msg: string, type?: string, severity?: string) => void;
  renderHud: () => void;
  placementOverlayEl: HTMLDivElement;
  placementLabelEl: HTMLDivElement;
  sendDevelopmentBuild: (
    payload: { type: "BUILD_STRUCTURE"; x: number; y: number; structureType: PlacedStructureType },
    optimistic: () => void,
    opts: { x: number; y: number; label: string; optimisticKind: OptimisticStructureKind }
  ) => boolean;
  applyOptimisticStructureBuild: (x: number, y: number, kind: OptimisticStructureKind) => void;
  sendGameMessage: (payload: { type: "BUILD_AFC" | "CALL_DOWN_AFC"; x: number; y: number }) => boolean;
  /** Confirmed Relay Beacon on a tile not settled yet: garrison (and expand) first, then build. See client-relay-beacon-placement.ts. */
  startRelayBeaconChain: (tile: Tile) => void;
  /** The big confirm prompt at the tapped tile (client-tap-confirm-button.ts); shown for Relay Beacon placement. */
  confirmPrompt?: Pick<TapConfirmButton, "offer" | "hide"> & Partial<Pick<TapConfirmButton, "notePoint">>;
};

export const createBuildingPlacementFlow = (state: ClientState, deps: BuildingPlacementFlowDeps) => {
  const isPlacementValidForTile = (tile: Tile | undefined): boolean => {
    if (!tile || !state.buildingPlacement.active) return false;
    const st = state.buildingPlacement.structureType;
    if (st === "AFC") return isValidAfcLandingTile(state, tile);
    if (st === "AFC_CALL_DOWN") return afcCallDownChargesForState(state) > 0 && !afcCallDownProblemForTile(state, tile.x, tile.y);
    if (landmarkConstructionBlocker(state.tiles, tile.x, tile.y)) return false;
    if (st === "RELAY_BEACON") return isRelayBeaconPlacementTarget(state, tile);
    if (st !== "HYDROWORKS") return false;
    return canBuildPlacementStructure(st, tile, state.me, state.gold, state.techIds, state.resourceSlots).available;
  };

  const removePlacementOverlay = (): void => {
    deps.confirmPrompt?.hide();
    deps.placementOverlayEl.style.display = "none";
  };

  const cancelBuildingPlacement = (): void => {
    state.buildingPlacement.active = false;
    state.buildingPlacement.structureType = "";
    resetBeaconExpansionClock(); // the next placement, even on this tile, grows from the beacon out again
    removePlacementOverlay();
    deps.renderHud();
  };

  const confirmBuildingPlacement = (): void => {
    if (!state.buildingPlacement.active) return;
    const { structureType, x, y } = state.buildingPlacement;
    if (structureType === "AFC") {
      const tile = state.tiles.get(deps.keyFor(x, y));
      if (!isPlacementValidForTile(tile)) {
        const plan = clientAfcLandingPlan(state, tile);
        deps.pushFeed(plan?.blocker ? `Can't land an AFC here: ${afcLandingBlockerText(plan)}.` : "Your new AFC needs land you control, outside a capture hold.", "combat", "warn");
        cancelBuildingPlacement();
        return;
      }
      deps.sendGameMessage({ type: "BUILD_AFC", x, y });
      cancelBuildingPlacement();
      return;
    }
    if (structureType === "AFC_CALL_DOWN") {
      const tile = state.tiles.get(deps.keyFor(x, y));
      if (!isPlacementValidForTile(tile)) {
        deps.pushFeed(afcCallDownPlacementCopy(state, x, y).prompt.label, "combat", "warn");
        return; // stay in placement so the player can pick another tile
      }
      deps.sendGameMessage({ type: "CALL_DOWN_AFC", x, y });
      cancelBuildingPlacement();
      return;
    }
    if (structureType !== "HYDROWORKS" && structureType !== "RELAY_BEACON") {
      cancelBuildingPlacement();
      return;
    }
    const tile = state.tiles.get(deps.keyFor(x, y));
    if (!isPlacementValidForTile(tile)) {
      deps.pushFeed("Cannot build here. The tile is no longer valid.", "combat", "warn");
      cancelBuildingPlacement();
      return;
    }
    if (structureType === "RELAY_BEACON" && tile && tile.ownershipState !== "SETTLED") {
      deps.startRelayBeaconChain(tile);
      cancelBuildingPlacement();
      return;
    }
    deps.sendDevelopmentBuild(
      { type: "BUILD_STRUCTURE", x, y, structureType },
      () => deps.applyOptimisticStructureBuild(x, y, structureType),
      { x, y, label: `${structureDisplayName(structureType)} at (${x}, ${y})`, optimisticKind: structureType }
    );
    cancelBuildingPlacement();
  };

  /**
   * `anchor` (client px) places the confirm prompt when placement starts without a map tap, e.g. from the
   * HUD tracker; otherwise the prompt stays at the last tap, which is the placement tile.
   */
  const renderPlacementOverlay = (anchor?: { x: number; y: number }): void => {
    if (!state.buildingPlacement.active) {
      removePlacementOverlay();
      return;
    }
    const st = state.buildingPlacement.structureType;
    if (st === "AFC_CALL_DOWN") {
      const copy = afcCallDownPlacementCopy(state, state.buildingPlacement.x, state.buildingPlacement.y);
      setFirstSight(deps.placementLabelEl, undefined);
      const prompt = offerBesideTileSheet(copy.prompt);
      // Without the prompt (phones) the bar says why this tile can't take it.
      deps.placementLabelEl.textContent = !prompt && copy.prompt.disabled ? copy.prompt.label : copy.label;
      deps.placementOverlayEl.style.display = "flex";
      if (anchor) deps.confirmPrompt?.notePoint?.(anchor.x, anchor.y);
      deps.confirmPrompt?.offer(prompt, confirmBuildingPlacement);
      return;
    }
    const name = st === "AFC" ? "Automated Fabrication Complex" : structureDisplayName(st);
    const placementTile = state.tiles.get(deps.keyFor(state.buildingPlacement.x, state.buildingPlacement.y));
    const cost = st === "RELAY_BEACON" ? relayBeaconPlacementCostLabel(state, placementTile) : "";
    const valid = st === "RELAY_BEACON" && isPlacementValidForTile(placementTile);
    // How much ground the beacon adds here, as the map shows it growing (owner, First-15 round 1).
    const reach = valid ? beaconNewReachLabel(beaconReachExpansionCached(state, state.buildingPlacement.x, state.buildingPlacement.y).tiles.length) : "";
    // "reach" and "m.p." are explained on first sight for a newcomer (client-hud-explain-first-sight.ts).
    setFirstSight(deps.placementLabelEl, firstSightCostKey(reach) ?? firstSightCostKey(cost));
    // An AFC landing blows up what's in its footprint: say so before the player confirms (owner decision 2026-12-19).
    const afcPlan = st === "AFC" ? clientAfcLandingPlan(state, placementTile) : undefined;
    const afcWarning = afcPlan && !afcPlan.blocker ? afcLandingWarningText(state, afcPlan) : "";
    deps.placementLabelEl.textContent = `Placing ${name}${cost ? ` (${cost})` : ""}${reach ? ` · ${reach}` : ""}${afcWarning ? ` · ⚠ ${afcWarning}` : ""} — click a tile to move, then confirm`;
    deps.placementOverlayEl.style.display = "flex";
    if (st !== "RELAY_BEACON") return;
    if (anchor) deps.confirmPrompt?.notePoint?.(anchor.x, anchor.y);
    // On phones the bar at the foot has the same words and its own Confirm; the prompt lay over the very land the
    // player was judging (fast playtest run 14, pt-oldphone and pt-explorer).
    deps.confirmPrompt?.offer(offerBesideTileSheet(valid ? { label: "Build Relay Beacon", cost: `${cost} · ${reach}` } : { label: "Pick a highlighted tile", disabled: true }), confirmBuildingPlacement);
  };

  return {
    isPlacementValidForTile,
    cancelBuildingPlacement,
    confirmBuildingPlacement,
    renderPlacementOverlay,
    removePlacementOverlay
  };
};
