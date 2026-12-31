// The tutorial guide's input: what evaluateGuide (tutorial-guide-steps.ts) reads,
// built from ClientState by tutorial-guide-input.ts. Split out of
// tutorial-guide-steps.ts to keep that file under the 500-line limit.

import type { OnboardingChecklistState } from "../client-onboarding-checklist/client-onboarding-checklist.js";
import type { FealtyStanding } from "../client-fealty/client-fealty.js";
import type { GuideFootholdTargets } from "./tutorial-guide-foothold-targets.js";
import type { GuideScoutStatus } from "./tutorial-guide-explore-target.js";
import type { GuideTruceStage } from "./tutorial-guide-contest-input.js";
import type { GuideCamp } from "./tutorial-guide-camp-input.js";
import type { GuideRegiments } from "./tutorial-guide-regiments-input.js";
import type { GuideFarmPlot } from "./tutorial-guide-farm-plot.js";
import type { GuideFoodMarkAction } from "./tutorial-guide-food-marks.js";
import type { GuideFoodExploreStatus, GuideFoodStepId } from "./tutorial-guide-food-explore.js";
import type { GuideIslandDock } from "./tutorial-guide-island-dock.js";
import type { GuideDockLead } from "./tutorial-guide-dock-lead.js";
import type { GuideGrow } from "./tutorial-guide-grow-input.js";
import type { GuideChargesStage } from "./tutorial-guide-charges-step.js";
import type { GuideBuildPlots } from "./tutorial-guide-build-plots.js";

export type GuideInput = {
  checklist: Pick<
    OnboardingChecklistState,
    "step" | "townFound" | "townExpanded" | "foodFound" | "foodExpanded" | "foodSlotsFound" | "foodSlotsClaimed" | "foodSlotsTarget" | "highlightTiles" | "relayBeaconSite"
  >;
  /** Towns and food tiles to Garrison (own frontier) or Expand To (neutral, in vision): tutorial-guide-foothold-targets.ts. */
  footholdTargets: GuideFootholdTargets;
  /** Input signals (client-map-input.ts): the player dragged / zoomed the map themselves. */
  panned: boolean;
  zoomed: boolean;
  /** The side panel (desktop) or mobile panel currently open, if any. */
  openPanel: string | null;
  /** The manpower number has explained itself on this device (client-hud-explain.ts). */
  manpowerExplained?: boolean;
  /** How far the House Charges keep choice has got (tutorial-guide-charges-step.ts). Unset: nothing to choose. */
  chargesStage?: GuideChargesStage;
  /** The sealed cards wait at the map's left edge (or are only hidden for a moment): the crest is not the way to them. */
  chargesCardsOut?: boolean;
  activityDashboardOpen: boolean;
  /** The new desktop HUD is active: the Activity dashboard is its Chronicle. */
  hudV2: boolean;
  /** Manifests the player has commissioned (state.techIds, excluding the tree root). */
  manifestCount: number;
  /**
   * The next Manifest's Coin price (the catalog's, so it matches the Manifests screen) and the player's Coin.
   * Absent before the catalog arrives: the commission step then doesn't wait.
   */
  manifestPrice?: { cost: number; coin: number };
  /** The Industrial Tooling Module has been commissioned (it may still be on its way to the AFC). */
  manufactoryResearched: boolean;
  /** The Industrial Tooling Module is installed on an active AFC, so a Manufactory can be built (hideTechLockedTileAction). */
  manufactoryUnlocked: boolean;
  /** An AFC upgrade is ready to install (a Manifest unlocked a tier and nothing is installed there yet): client-afc-upgrade-ready.ts. */
  afcUpgradeReady: boolean;
  /** The player has installed at least one AFC upgrade. */
  afcUpgradeInstalled: boolean;
  /** At least one FOOD slot is free: the Manufactory needs one (structure-slots.ts). */
  foodSlotFree: boolean;
  /** A building other than a Relay Beacon or a Farm Plot (food, not the Manufactory the build chapter teaches). */
  ownsBuiltStructure: boolean;
  /** Where a Farm Plot can free a FOOD slot, and whether one is already going up. A function: computed only when a step asks. */
  farmPlot?: () => GuideFarmPlot;
  /** Whether a food-step mark's action is on offer on that tile now (tutorial-guide-food-marks.ts). Unset: every mark passes. */
  foodMarkValid?: (action: GuideFoodMarkAction, at: { x: number; y: number }) => boolean;
  /** Each food step's one drone flight, remembered across reloads (tutorial-guide-food-explore.ts). Unset: "unused". */
  foodExplore?: (stepId: GuideFoodStepId) => GuideFoodExploreStatus;
  /** The player owns (or is building) a Relay Beacon. */
  ownsRelayBeacon: boolean;
  /** The best tile for a Relay Beacon that adds the most new reach (client-relay-beacon-site.ts), if any. A function: computed only when a step asks. */
  beaconSite: () => { x: number; y: number } | undefined;
  /** The player's garrisoned town tiles: where a Manufactory goes. */
  buildTargetTiles: ReadonlyArray<{ x: number; y: number }>;
  /** Which of buildTargetTiles has an open plot for the Manufactory (tutorial-guide-build-plots.ts). Unset: all of them. */
  buildPlots?: () => GuideBuildPlots;
  /** The player has met another House (not Planetary Defense), by its land or by a message: client-met-players.ts. */
  rivalHouseMet: boolean;
  /** Diplomacy panel/screen open, or a truce or alliance offered or in force. */
  diplomacyUsed: boolean;
  /** Mustering unlocks on first contact with Planetary Defense or a rival House (client-muster-unlock.ts). */
  musterUnlocked: boolean;
  ownsMusterFlag: boolean;
  /** Regiments on or bound for the player's flags; undefined while standing regiments are off (tutorial-guide-regiments-input.ts). */
  regiments?: GuideRegiments | undefined;
  musterTargetTiles: ReadonlyArray<{ x: number; y: number }>;
  /** An attack the player ordered is under way (parked on a flag, in flight or resolving). */
  attackLaunched: boolean;
  /** Planetary Defense or rival tiles touching the player's land, allies and truce partners left out. A function: computed only when a step asks. */
  attackTargetTiles: () => ReadonlyArray<{ x: number; y: number }>;
  /** How far the first truce has got (tutorial-guide-contest-input.ts). */
  truceStage: GuideTruceStage;
  /** A flag of the player's marches on a rival House: the guide asked for a truce with the House being invaded (2026-12-31, pt-predator). */
  marchingOnRival?: boolean;
  /** The Insurgent camp the last chapter is about (tutorial-guide-camp-input.ts). */
  camp: GuideCamp;
  /** The "Grow your town" path's targets (tutorial-guide-grow-input.ts). A function: computed only when a step asks. */
  grow: () => GuideGrow;
  /** The dock on the player's own land, whatever chapter the guide is on (islandDock is only for the foothold). */
  landDock?: () => GuideIslandDock | undefined;
  /** Your standing with the met rival Houses: SWEAR when one is at least twice your size (client-fealty.ts). */
  allianceStanding: FealtyStanding;
  /** A deal screen shows its alliance option, or an alliance is offered or in force. */
  allianceSeen: boolean;
  /** The player's manpower and cap: the last step tells a player at or over the cap to spend, not to wait. */
  manpower?: { current: number; cap: number };
  /** The scout drone: ready to launch, in the air, or no AFC to launch from (tutorial-guide-explore-target.ts). */
  scout: GuideScoutStatus;
  /** Unexplored ground near home to send the drone toward; undefined when all of it has been seen. A function: computed only when a step asks. */
  exploreTarget: () => { x: number; y: number } | undefined;
  /** Distinct drone flights this page load (capped at GUIDE_EXPLORE_MAX_FLIGHTS): the town step's cap. The food steps use foodExplore. */
  scoutFlights: number;
  /** The nearest unowned town while the player holds none and it is still in fog (state.guideTownLead). */
  townLead?: { x: number; y: number };
  /** Drone charges still missing to fly the whole way to townLead (0 when enough are ready). */
  townLeadChargesShort?: number;
  /** The nearest unowned town is more than one drone leg away: no lead to fly to, the player is probably on an island. */
  townLeadFar?: boolean;
  /** With townLeadFar and no dock on the player's land: the nearest dock that may be on it (tutorial-guide-dock-lead.ts). */
  dockLead?: GuideDockLead;
  /** The player's land is a fully seen island (not just a far town lead): the copy may say so. */
  islandSealed?: boolean;
  /** The dock to steer to on an island (tutorial-guide-island-dock.ts). */
  islandDock?: GuideIslandDock;
  /** Home is known and every tile within the search radius has been seen: nothing left for Explore to point at. */
  nothingToExplore: () => boolean;
};
