import { marchManpowerWaitMs } from "./client-march-arrival/client-march-manpower-wait.js";
import { LIKELY_LOSS } from "./client-battle-progress/client-odds-reason.js";
import { supplyTradeAttackWarningText, type SupplyWarningState } from "./client-supply-trade-attack-warning/client-supply-trade-attack-warning.js";
import { attackFloorForPlayer } from "./client-attack-commit/client-attack-floor.js";
import { MUSTER_ATTACK_COST, REGIMENT_SIZE, regimentEffortCommit, musterFillRatePerMin } from "@border-empires/shared";
import { CERTAIN_WIN_CHANCE } from "./client-launch-tile-risk/client-launch-tile-risk.js";
import { marchLaunchTileRisk } from "./client-launch-tile-risk/client-march-tile-risk.js";
import { campRewardNote } from "./client-attack-sheet-notes/client-camp-reward-note.js";
import { attackSheetNotes, rivalReachLandNote } from "./client-attack-sheet-notes/client-attack-sheet-notes.js";
import { nearbyWarGrowthLine, sheetNoteLines } from "./client-attack-cost-lines/client-attack-cost-lines.js";
import { musterFillEtaMs, musterFillNote } from "./client-muster-fill-eta/client-muster-fill-eta.js";
import { buildArrowGestureSetMusterPayload } from "./client-arrow-gesture-confirm-payload.js";
import { showEffortConfirmSheet, type EffortConfirmSheetHandle } from "./client-effort-confirm-sheet/client-effort-confirm-sheet.js";
import { armyStandsAt } from "./client-march-follow/client-march-card-army.js";
import type { ArrowGesturePoint } from "./client-arrow-gesture-confirm-payload.js";
import { flagsFillFromRegimentsOnly } from "./client-regiments/client-regiments-flag-note.js";
import { REPLACES_LOSSES_LINE, tooWornLine, wornLine, wornStrength } from "./client-regiments/client-regiments-march-strength.js";
import { isRegimentCampTarget, regimentAttackPresetNote, regimentAttackRatio, regimentSizedAttackTarget } from "./client-regiments/client-regiments-attack-sheet.js";
import { regimentBattleWinChanceAt, regimentWinCostLine } from "./client-regiments/client-regiments-battle-odds.js";
import { marchAgainstLine, openingMarchPreset, shortHandedGate, shortHandedOddsLine } from "./client-regiments/client-regiments-march-short.js";
import { regimentMarchCall } from "./client-regiments/client-regiments-attack-need.js";
import { freshAtHome, wornWithFresh } from "./client-regiments/client-regiments-worn.js";
import { regimentCallGate, regimentCallLine, type RegimentCallPlan } from "./client-regiments/client-regiments-call-plan.js";
import type { ClientState } from "./client-state/client-state.js";
import type { FeedSeverity, FeedType } from "./client-types.js";
import { describeMarchWinChance, enemyTilesAlongLine, triggerWinChancePaintOnMarchArm } from "./client-win-chance-paint-trigger.js";
import { createMarchWinChancePreviewPoller, marchPreviewServerOdds } from "./client-march-win-chance-preview/client-march-win-chance-preview.js";
import { townGarrisonFood } from "./client-town-food-demand/client-town-garrison-food.js";
import { hardestOnTheWayLine, outOfSightLine } from "./client-regiments/client-regiments-way-fights.js";
import { rivalStageName } from "./client-regiments/client-regiments-rival.js";
import { marchPlaceName } from "./client-march-targets/client-march-targets.js";
import { flankLine, goalSupplyLine } from "./client-regiments/client-regiments-tactics.js";
import { UNEXPLORED_ON_THE_WAY, aboutTimeText, marchArrivalMs, marchCrossesUnexplored, marchLaunchTile } from "./client-march-arrival/client-march-arrival.js";
import { marchBudget, marchBudgetLine, type MarchBudget } from "./client-march-budget/client-march-budget.js";
import { expandManpowerCostForTarget } from "./client-expand-price/client-expand-price.js";
import { marchStrikeNote, marchTravel, type MarchStep } from "./client-march-attack-actions/client-march-time.js";
import { marchClaimCostNote, marchClaimTiles, marchFlagFillNote, marchRivalLandWear } from "./client-march-attack-actions/client-march-claim-cost.js";
import { integrityAfterCaptureLine, marchClaimsGate, marchGoGate, marchPoolLine, marchPoolNeed, marchRouteSteps, regimentMarchPoolLine, regimentMarchWearLine, REGIMENT_MARCH_MOVES_LINE, SEND_ANYWAY_LABEL, type GoGate } from "./client-march-sheet-truth/client-march-sheet-truth.js";

// F-revision (docs/replenishment-update-plan.md, "the hold-drag gesture is
// replaced by click-to-target"): the confirm sheet shown after a March-To
// target click (client-arrow-gesture-confirm.ts's seam). The sheet's DOM
// (slider, Normal/Extra/Double presets, Escape/Enter handling) is the shared
// effort sheet in client-effort-confirm-sheet.ts -- the same one Launch
// Attack opens -- and this module only adds the
// march-specific parts: the SET_MUSTER payload on "Go", a live win-chance
// line under the slider (describeMarchWinChance), and
// client-win-chance-paint-trigger.ts's label trigger -- called once on open
// and again on every slider/preset change, passing the currently chosen
// commitManpower so the win-chance labels along the arrow are slider-live
// (the old hold-drag version computed them once at the target's base cost
// and never updated them against the chosen commitment). Both score the
// target against the server's march ATTACK_PREVIEW once it arrives
// (client-march-win-chance-preview.ts), re-read on the sheet's refresh tick.

export type ArrowGestureConfirmSheetDeps = {
  sendGameMessage: (payload: unknown) => boolean;
  /** Asks what is left to ask once Go is pressed, then runs `go` (the march) or drops it. */
  confirmGo?: (go: () => void) => void;
  pushFeed: (msg: string, type?: FeedType, severity?: FeedSeverity) => void;
  renderHud: () => void;
};

/** Slider floor: the target tile's fort requirement if settled, else the generic attack cost -- same rule buildMusterCommitView uses (a held tile's flag commitment is scaled to its own floor server-side, see flagCommitForTarget). */
const floorForTarget = (state: Pick<ClientState, "tiles"> & Partial<Pick<ClientState, "domainIds">>, target: ArrowGesturePoint, keyFor: (x: number, y: number) => string): number => {
  const targetTile = state.tiles.get(keyFor(target.x, target.y));
  // A flag of regiments sends a ratio, which the sim reads against the target's own cost, a frontier tile's too.
  return targetTile?.ownershipState === "SETTLED" || flagsFillFromRegimentsOnly()
    ? attackFloorForPlayer(state, targetTile)
    : MUSTER_ATTACK_COST;
};

/**
 * A march claims neutral land on its way, and each claim is charged to the
 * pool (not the flag) at that tile's expand price, which rises with its
 * distance from home (runtime-frontier-command.ts) -- on top of what the flag
 * stages. The sheet only spoke of the commitment, so a long march looked like
 * it drained the pool for nothing (2026-11-12 playtest: 943 -> 97 on a 295 commit).
 */
export const claimCostNote = (claimPrices: readonly number[], noClaimPrice?: number): string => marchClaimCostNote(claimPrices, noClaimPrice);

/** Half a regiment: less wear than this stays behind Details. */
const WEAR_WORTH_SAYING = 50;

let activeHandle: EffortConfirmSheetHandle | undefined;

/** Tears down the confirm sheet if it is the march sheet, without sending anything. Safe to call when none is shown. */
export const hideArrowGestureConfirmSheet = (): void => {
  const handle = activeHandle;
  activeHandle = undefined;
  handle?.close();
};

/** The fill time for the flag at `origin` to hold the commitment, then the launch-tile warning for a defended target. */
export const marchSheetNote = (
  state: Pick<ClientState, "tiles" | "me"> & Partial<Pick<ClientState, "manpower" | "manpowerCap" | "domainIds">>,
  origin: ArrowGesturePoint,
  target: ArrowGesturePoint,
  keyFor: (x: number, y: number) => string,
  commitManpower: number,
  winChance: number | undefined,
  fightTiles?: ReadonlyArray<{ x: number; y: number }>,
  travel?: readonly MarchStep[]
): string => {
  const muster = state.tiles.get(keyFor(origin.x, origin.y))?.muster;
  const held = muster?.ownerId === state.me ? muster.amount : 0;
  const fillArgs = [commitManpower - held, muster?.ratePerMin ?? musterFillRatePerMin(state.manpowerCap ?? 0, state.manpower ?? 0), state.manpower ?? Number.POSITIVE_INFINITY] as const;
  const fill = musterFillNote(...fillArgs);
  const fillMs = musterFillEtaMs(...fillArgs);
  const when = travel && travel.length > 0 && fillMs !== undefined ? marchStrikeNote(fillMs, travel) : fill;
  const marchTarget = state.tiles.get(keyFor(target.x, target.y))?.ownerId;
  // An empty target can still have rival land in front of it: those fights cost a launch tile the same way.
  const fightsOnTheWay = (fightTiles ?? []).some((tile) => tile.x !== target.x || tile.y !== target.y);
  const risky = fightsOnTheWay || (Boolean(marchTarget && marchTarget !== state.me) && (winChance === undefined || winChance < CERTAIN_WIN_CHANCE));
  // The flag can fill past the commitment (first-15 r4, pt-predator): said with the fill time, while it still fills.
  const overfill = fill && marchFlagFillNote(state.manpowerCap ?? 0, muster?.ownerId === state.me ? muster.capLevel : undefined, commitManpower);
  // Fights along the way pause nearby towns' growth the same as a Launch Attack (runtime-population-growth.ts).
  const points = [origin, ...(fightTiles ?? []), target];
  return attackSheetNotes({
    warnings: [risky ? marchLaunchTileRisk(state, [...(fightTiles ?? []), target], keyFor) : ""],
    facts: [when, overfill, campRewardNote(state, [state.tiles.get(keyFor(target.x, target.y))]), nearbyWarGrowthLine(state, points, keyFor)]
  });
};

/**
 * Shows the confirm sheet for a just-confirmed arrow-drag gesture from
 * `origin` to `target`. Clears `state.pendingArrowGestureConfirm` on both
 * "Go" and cancel/dismiss -- there is at most one pending confirm at a time.
 */
export const showArrowGestureConfirmSheet = (
  state: Pick<ClientState, "tiles" | "manpowerCap" | "pendingArrowGestureConfirm" | "arrowGesture" | "me" | "winChancePaint" | "attackPreviewCacheByKey" | "captureAlert"> &
    Pick<ClientState, "expandPriceAnchors" | "expandDistanceCostMult"> & Partial<Pick<ClientState, "manpower">> &
    Partial<Pick<ClientState, "allies" | "dockPairs" | "activeAetherBridges" | "defensibilityPct" | "ownedT" | "settledT" | "settledE" | "resourceSlots">> &
    SupplyWarningState & Partial<Pick<ClientState, "domainIds" | "manpowerRegenPerMinute" | "nextManpowerBatchAmount" | "nextManpowerBatchAmountAt">>,
  origin: ArrowGesturePoint,
  target: ArrowGesturePoint,
  keyFor: (x: number, y: number) => string,
  deps: ArrowGestureConfirmSheetDeps
): void => {
  const inRegiments = flagsFillFromRegimentsOnly();
  const floor = floorForTarget(state, target, keyFor);
  // Each claim on the way priced at its own tile; with none in the way, a claim near the target is quoted.
  const claimTiles = marchClaimTiles(state, origin, target, keyFor);
  const claimPrices = claimTiles.map((tile) => expandManpowerCostForTarget(state, tile));
  const claimsTotal = claimPrices.reduce((sum, price) => sum + Math.ceil(price), 0);
  const wear = inRegiments ? marchRivalLandWear(state, origin, target, keyFor) : 0;
  const wearLine = regimentMarchWearLine(wear);
  // In regiments: the ones the target takes, which the flag calls and trains by itself once the march is ordered.
  const callAt = (ratio: number): RegimentCallPlan | undefined => (inRegiments ? regimentMarchCall(state, origin, target, ratio, floor, keyFor) : undefined);
  const callFor = (commitManpower: number): RegimentCallPlan | undefined => callAt(regimentAttackRatio(commitManpower, floor));
  // Both can still be sent: the pool refills, and a home may free up while the march is under way.
  const regimentGate = (commitManpower: number): GoGate | undefined => {
    if (!inRegiments) return undefined;
    const plan = callFor(commitManpower);
    const short = plan && regimentCallGate(plan);
    return marchClaimsGate(claimsTotal, state.manpowerCap) ?? (short && shortHandedGate(keyFor(target.x, target.y), plan, short, SEND_ANYWAY_LABEL));
  };
  // The walk itself, after the wait for a flag that stands empty (playtest 2026-12-29: "at the flag" read as the fight).
  const walkMs = marchArrivalMs({ me: state.me, tiles: state.tiles, dockPairs: state.dockPairs ?? [], activeAetherBridges: state.activeAetherBridges ?? [] }, origin, target);
  const unexplored = inRegiments && marchCrossesUnexplored(state, origin, target) ? ` · ${UNEXPLORED_ON_THE_WAY}` : "";
  const reachLineFor = (plan: RegimentCallPlan | undefined): string => {
    if (walkMs === undefined) return "";
    // Seen in play 2026-12-29: "in ~2 min" with 13 manpower for 260 of land. The march stands still until the pool pays.
    const need = claimsTotal + (plan?.train.length ?? 0) * REGIMENT_SIZE;
    if (state.manpower !== undefined && need > state.manpower) {
      const march = (plan?.here === 0 ? plan.readyInMs : 0) + walkMs;
      // No time for land that costs more than the player can ever hold: the gate says so instead.
      const wait = marchClaimsGate(claimsTotal, state.manpowerCap) ? undefined : marchManpowerWaitMs(state, need, Date.now());
      return wait === undefined ? `Stops on the way until your manpower covers it · ${aboutTimeText(march)} of marching` : `Stops on the way for manpower · reaches (${target.x}, ${target.y}) in ${aboutTimeText(wait + march)}`;
    }
    const ready = plan?.readyInMs ?? 0;
    return `Reaches (${target.x}, ${target.y}) in ${aboutTimeText(plan?.here === 0 ? ready + walkMs : Math.max(ready, walkMs))}${unexplored}`;
  };
  const marchTarget = state.tiles.get(keyFor(target.x, target.y));
  const movesLine = marchTarget?.ownerId && marchTarget.ownerId !== state.me && marchTarget.ownershipState !== "FRONTIER" ? REGIMENT_MARCH_MOVES_LINE : "";
  const flankNote = inRegiments ? flankLine(state, marchLaunchTile(state, origin, target), marchTarget, origin) : "";
  const supplyNote = inRegiments ? goalSupplyLine(state, marchTarget) : "";
  const wornFor = (plan: RegimentCallPlan): number | undefined => wornStrength(state.tiles.get(keyFor(origin.x, origin.y)), state.me, plan.need);
  /** A camp's roll goes by the men who are there; a battle's odds come from the server. */
  const strengthSent = (commitManpower: number): number | undefined => {
    const plan = marchTarget && isRegimentCampTarget(marchTarget) ? callFor(commitManpower) : undefined;
    return plan && wornFor(plan);
  };
  // What decides the order: who goes, when, for how much, and what is against a likely loss. The rest is behind Details:
  // nine lines of it stood over the first battle, and only the win chance was read (six-player playtest round 19, pt-grandparent).
  const leaving = inRegiments ? tooWornLine(state, state.tiles.get(keyFor(origin.x, origin.y))) : "";
  const garrisoned = marchTarget !== undefined && regimentSizedAttackTarget(state.me, marchTarget);
  /** A likely loss at this effort, by the odds the card shows; the march preview scores a battle as a plain attack, far too low. */
  const likelyLoss = (ratio: number): boolean => {
    const battle = regimentBattleWinChanceAt(keyFor(target.x, target.y), ratio);
    return garrisoned && (shortHandedOddsLine(keyFor(target.x, target.y), callAt(ratio), battle) !== undefined || (battle ?? serverWinChance() ?? 1) < LIKELY_LOSS);
  };
  // For a town nobody holds, what taking it does to the House is what there is to weigh: the card quoted 150 manpower
  // alone, and the town went unfed and Integrity fell (round 20, pt-oldphone).
  const openTown = marchTarget?.ownerId ? undefined : marchTarget?.town;
  const openTownFood = openTown && state.resourceSlots ? townGarrisonFood({ ...state, resourceSlots: state.resourceSlots }, openTown.populationTier)?.short ?? 0 : 0;
  // A march with nobody to fight on it is weighed by its land as well: one towards an unseen rival took Integrity from
  // 100% to 80%, said only under Details (round 22, pt-grandparent).
  const noFight = (): boolean => openTown !== undefined || enemyOnLine.length === 0;
  // Four ordered at 76% had walked through a rival's open land, and went in at 250 of 400: 53% (round 22, pt-techtree).
  const wearOnCard = garrisoned && wear >= WEAR_WORTH_SAYING ? wearLine : "";
  const landLines = (): string => openTown ? sheetNoteLines(openTownFood > 0 ? `${openTownFood} food short once garrisoned` : "", integrityLine) : noFight() ? sheetNoteLines(integrityLine) : "";
  const regimentNote = (plan: RegimentCallPlan | undefined, ratio: number): string =>
    sheetNoteLines(plan ? regimentCallLine(plan) : "", outOfSightLine(state.me, marchTarget), hardestOnTheWayLine(state.me, enemyOnLine.map(({ tile }) => tile), target, ratio), wearOnCard, campRewardNote(state, [marchTarget]), plan ? leaving || wornWithFresh(wornLine(wornFor(plan), plan.need), freshAtHome(state, origin)) : "", reachLineFor(plan), likelyLoss(ratio) ? marchAgainstLine(serverOdds()?.defender) : "", regimentMarchPoolLine(claimsTotal, (plan?.train.length ?? 0) * REGIMENT_SIZE, state.manpower), landLines());
  const regimentDetails = (plan: RegimentCallPlan | undefined, ratio: number): string =>
    sheetNoteLines(garrisoned ? regimentWinCostLine(keyFor(target.x, target.y), ratio) : "", garrisoned && !likelyLoss(ratio) ? marchAgainstLine(serverOdds()?.defender) : "", flankNote, growthLine, integrityLine && !noFight() ? attackSheetNotes({ warnings: [integrityLine] }) : "", supplyNote, plan ? REPLACES_LOSSES_LINE : "", wearOnCard ? "" : wearLine, movesLine);
  // The land-route check runs once, before anything is quoted (Playtest Run 7, PR 5): a beach across water read
  // "Win chance 100%" and the march stopped with "No land route" after Go.
  const routeSteps = marchRouteSteps({ me: state.me, tiles: state.tiles, dockPairs: state.dockPairs ?? [], activeAetherBridges: state.activeAetherBridges ?? [] }, origin, target);
  const travel = marchTravel(state, origin, target, keyFor);
  const originMuster = state.tiles.get(keyFor(origin.x, origin.y))?.muster;
  const heldInFlag = originMuster?.ownerId === state.me ? originMuster.amount : 0;
  // The march's whole draw against the pool, and Integrity once the target and the claims on the way are owned.
  const poolNeed = (commitManpower: number): number => marchPoolNeed(commitManpower, heldInFlag, claimPrices);
  // Integrity counts every tile the march would own: claims, the enemy tiles it fights through, and the target.
  const enemyOnLine = enemyTilesAlongLine(state, origin.x, origin.y, target.x, target.y, keyFor);
  const poolLine = (commitManpower: number): string => marchPoolLine(poolNeed(commitManpower), state.manpower);
  const poolFits = (commitManpower: number): boolean => state.manpower === undefined || poolNeed(commitManpower) <= state.manpower;
  const integrityLine = integrityAfterCaptureLine(state, [...claimTiles, ...enemyOnLine.map(({ x, y }) => ({ x, y })), target]);
  // What the fights on the way take and what is left for the target, by the server's rule. A flag of regiments sends
  // its effort's worth at every tile, so nothing is shared out.
  const budgetFor = (commitManpower: number): MarchBudget =>
    inRegiments ? { byTile: new Map(), spentOnWay: 0, leftForTarget: commitManpower } : marchBudget(state, {
      fights: enemyTilesAlongLine(state, origin.x, origin.y, target.x, target.y, keyFor),
      target,
      targetTile: state.tiles.get(keyFor(target.x, target.y)),
      commit: commitManpower,
      held: heldInFlag,
      pool: state.manpower === undefined ? undefined : state.manpower - claimPrices.reduce((sum, price) => sum + Math.ceil(price), 0),
      nowMs: Date.now()
    });
  // A march paused a town's growth and the card had not said so (the same round, pt-oldphone).
  const growthLine = enemyOnLine.length > 0 ? nearbyWarGrowthLine(state, [origin, ...enemyOnLine, target], keyFor) : "";
  const targetIsFight = enemyOnLine.some((tile) => tile.x === target.x && tile.y === target.y);
  // Only land won by a fight can sit inside a rival's reach; claims never can.
  const reachTile = targetIsFight ? state.tiles.get(keyFor(target.x, target.y)) : undefined;
  const reachLine = reachTile ? rivalReachLandNote(state, [reachTile]) : "";
  const noClaimPrice = expandManpowerCostForTarget(state, target);
  // The march ends in an ATTACK on the target's owner, which ends supply trades with them.
  const marchSupplyWarning = supplyTradeAttackWarningText(state, state.tiles.get(keyFor(target.x, target.y))?.ownerId);
  // Opening this sheet closes any previous one, whose onCancel runs after
  // the caller already stored THIS gesture -- only clear state we own.
  const pending = state.pendingArrowGestureConfirm;
  const gesture = state.arrowGesture;
  // Every labelled tile on the arrow is scored by the server, not only the target.
  const preview = createMarchWinChancePreviewPoller(origin, target, deps.sendGameMessage, undefined, () =>
    enemyTilesAlongLine(state, origin.x, origin.y, target.x, target.y, keyFor)
  );
  const serverOdds = () => marchPreviewServerOdds(state, origin, target, keyFor);
  const serverWinChance = (): number | undefined => serverOdds()?.winChance;
  const serverWinChanceAt = (x: number, y: number): number | undefined => marchPreviewServerOdds(state, origin, { x, y }, keyFor)?.winChance;
  const paint = (commitManpower: number): void => {
    const budget = budgetFor(commitManpower);
    triggerWinChancePaintOnMarchArm(state, origin.x, origin.y, target.x, target.y, "visible", keyFor, performance.now(), {
      committedManpower: budget.leftForTarget,
      baseMusterCost: floor,
      byTile: budget.byTile
    }, serverWinChanceAt);
  };
  let handle: EffortConfirmSheetHandle | undefined;
  const clearPending = (): void => {
    if (activeHandle === handle) activeHandle = undefined;
    if (state.pendingArrowGestureConfirm === pending) state.pendingArrowGestureConfirm = undefined;
    if (state.arrowGesture === gesture) state.arrowGesture = undefined;
  };
  // Named as on the button that led here: "Dock · House Brassmoor" opened a card for "(349, 204)".
  const place = inRegiments ? marchPlaceName(state, marchTarget) ?? rivalStageName(state, target) : undefined;
  handle = showEffortConfirmSheet({
    title: place ? `March: ${place}` : `${inRegiments ? "March" : "Commit march"} to (${target.x}, ${target.y})`,
    subtitle: `${place ? `To (${target.x}, ${target.y}) from` : "From"} (${origin.x}, ${origin.y})${marchSupplyWarning ? ` · ${marchSupplyWarning}` : ""}`,
    floor,
    cap: Math.max(floor, state.manpowerCap),
    ...(inRegiments ? { mode: "presets" as const, presetNote: regimentAttackPresetNote, preset: openingMarchPreset(keyFor(target.x, target.y), callAt) } : { mode: "slider" as const }),
    describe: (commitManpower) => {
      if (routeSteps === undefined) return "Odds unknown without a route";
      // Runs on open and every refresh tick: keep the server odds fresh and
      // repaint the arrow labels once they land, not only on slider moves.
      preview.poll();
      paint(commitManpower);
      const shortHanded = inRegiments ? shortHandedOddsLine(keyFor(target.x, target.y), callFor(commitManpower), regimentBattleWinChanceAt(keyFor(target.x, target.y), regimentAttackRatio(commitManpower, floor))) : undefined;
      if (inRegiments && enemyOnLine.length === 0) return "No enemy seen on the way";
      return shortHanded ?? `${describeMarchWinChance(state, target, keyFor, { committedManpower: budgetFor(commitManpower).leftForTarget, baseMusterCost: floor, strength: strengthSent(commitManpower) }, serverOdds())}${inRegiments ? "" : claimCostNote(claimPrices, noClaimPrice)}`;
    },
    // Before Go, not after (2026-11-28 playtest): the flag fills before it marches, and every fight on the way
    // that is beaten back costs the tile it was launched from.
    note: (commitManpower) =>
      routeSteps === undefined
        ? ""
        // In regiments: how many go or are called, and what the claims on the way cost (owner 2026-12-27).
        : inRegiments
        ? regimentNote(callFor(commitManpower), regimentAttackRatio(commitManpower, floor))
        : sheetNoteLines(
            attackSheetNotes({
              lead: [marchBudgetLine(budgetFor(commitManpower), targetIsFight), ...(poolFits(commitManpower) ? [poolLine(commitManpower)] : []), reachLine],
              warnings: [...(poolFits(commitManpower) ? [] : [poolLine(commitManpower)]), integrityLine]
            }),
            marchSheetNote(state, origin, target, keyFor, commitManpower, serverWinChance(), enemyTilesAlongLine(state, origin.x, origin.y, target.x, target.y, keyFor), travel)
          ),
    ...(inRegiments ? { details: (commitManpower: number) => (routeSteps === undefined ? "" : regimentDetails(callFor(commitManpower), regimentAttackRatio(commitManpower, floor))) } : {}),
    goGate: (commitManpower) => marchGoGate(routeSteps) ?? regimentGate(commitManpower),
    onChange: (commitManpower) => {
      if (routeSteps !== undefined) paint(commitManpower);
    },
    onConfirm: (commitManpower) => {
      const go = (): void => {
        // It may have stepped on while "End your protection?" was open.
        const from = (pending?.army && armyStandsAt(state, pending.army, origin)) ?? origin;
        const sent = deps.sendGameMessage(buildArrowGestureSetMusterPayload(from, target, inRegiments ? regimentEffortCommit(regimentAttackRatio(commitManpower, floor)) : commitManpower));
        // Playtest 2026-11-12 (pt-snacker): after Go nothing on screen said the march had left. The tracker's
        // flag row (⚑ … March) and the arrow on the map say so now; the feed keeps a line.
        if (sent) deps.pushFeed(`March sent: ${inRegiments ? `${regimentAttackRatio(commitManpower, floor)}:1` : `${commitManpower} manpower`} from (${from.x}, ${from.y}) to (${target.x}, ${target.y})`, "combat", "info");
        deps.renderHud();
      };
      clearPending();
      if (deps.confirmGo) deps.confirmGo(go);
      else go();
    },
    onCancel: clearPending
  });
  activeHandle = handle;
};
