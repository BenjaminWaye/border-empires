// Launch Attack (single tile, box-selected bulk, and Attack Connected Region)
// opens the same Normal / Extra / Double effort sheet. A tapped tile in a
// connected enemy region gets a This tile / All N connected switch on it, which
// reopens the sheet for the other choice
// March To uses (client-effort-confirm-sheet.ts) before queuing, so a manual
// attack can commit more than the target's muster floor for better odds
// (docs/replenishment-update-plan.md D6). The sheet only appears when at
// least one target is effort-eligible (SETTLED or holding captured ground,
// non-barbarian -- see isAttackEffortEligibleTarget); any other frontier or
// barbarian attack gains nothing
// from extra manpower, so it still fires on the first click -- unless the
// attack would raise a brand new muster flag, or the fight can be lost (an
// Insurgent camp): then the same sheet first asks, with where to raise the flag
// (docs/launch-attack-flag-placement-plan.md) and the win chance, and no effort
// controls when no target benefits from extra manpower.
import { confirmProtectionEnd } from "../client-newcomer-protection/client-newcomer-protection-confirm.js";
import { MUSTER_COMMIT_PRESET_MULTIPLIERS, musterCommitPresetAmount, type MusterCommitPreset } from "../client-muster-commit-tab/client-muster-commit-tab.js";
import { attackPreviewBreakdownForTarget } from "../client-queue-logic/client-attack-preview-logic.js";
import { besiegedOddsSuffix, targetShowsBesieged } from "../client-town-siege/client-town-siege.js";
import type { EffortSheetScope } from "../client-effort-confirm-sheet/client-effort-scope-section.js";
import { hideEffortConfirmSheet, showEffortConfirmSheet } from "../client-effort-confirm-sheet/client-effort-confirm-sheet.js";
import { supplyTradeAttackWarningsForTargets } from "../client-supply-trade-attack-warning/client-supply-trade-attack-warning.js";
import { confirmSupplyTradeEnd, type SupplyTradeSheet } from "../client-flag-supply-trade-confirm/client-flag-supply-trade-confirm.js";
import {
  attackEffortFloorForTarget,
  clearAttackCommit,
  isAttackEffortEligibleTarget,
  setAttackCommit
} from "../client-attack-commit/client-attack-commit.js";
import { fightPoints, gateOf, leadOf, strikesFor, warSubtitle } from "./client-launch-attack-targets.js";
import { launchFlagPlacement, placementSheetOptions, type LaunchFlagPlacement } from "./client-launch-attack-flag-placement.js";
import { attackFlagFillNote, attackFlagHoldsNote } from "../client-muster-fill-eta/client-muster-fill-eta.js";
import { regimentAttackPresetNote, regimentAttackRatio, regimentSizedAttackTarget } from "../client-regiments/client-regiments-attack-sheet.js";
import { flagsFillFromRegimentsOnly } from "../client-regiments/client-regiments-flag-note.js";
import { openingRegimentPreset, regimentSheetCall } from "../client-regiments/client-regiments-attack-need.js";
import type { RegimentCallPlan } from "../client-regiments/client-regiments-call-plan.js";
import { regimentEffortRatioFor } from "../client-muster-advance-effort/client-muster-advance-effort.js";
import { attackMayFail, attackOddsAtCommit, watchAttackOdds, weakestAttackOdds, weakestOddsText, type WeakestOdds } from "../client-attack-odds/client-attack-odds.js";
import { launchTileRiskNote } from "../client-launch-tile-risk/client-launch-tile-risk.js";
import { attackShortfallLine, attackSpendLine, nearbyWarGrowthLine } from "../client-attack-cost-lines/client-attack-cost-lines.js";
import { campRewardNote } from "../client-attack-sheet-notes/client-camp-reward-note.js";
import { launchLandWatch, attackSheetNotes, marchingFlagDrainNote, rivalReachLandNote } from "../client-attack-sheet-notes/client-attack-sheet-notes.js";
import type { ClientState } from "../client-state/client-state.js";
import { integrityAfterCaptureLine } from "../client-march-sheet-truth/client-march-sheet-truth.js";
import type { Tile } from "../client-types.js";
import { plainTileRegimentLine, regionRegimentsLine } from "../client-region-attack/client-region-attack-regiments.js";
import { followRegionAttack } from "../client-region-attack/client-region-attack.js";
import { hasOwnAttackEnRoute, type AttackEnRouteState } from "../client-attack-en-route-gate/client-attack-en-route-gate.js";

export type AttackLaunchScope = "single" | "bulk" | "region";

export type AttackLaunchDeps = {
  keyFor: (x: number, y: number) => string;
  pickOriginForTarget: (x: number, y: number) => Tile | undefined;
  isTileOwnedByAlly: (tile: Tile) => boolean;
  queueSpecificTargets: (targetKeys: string[]) => { queued: number; skipped: number; queuedKeys: string[] };
  processActionQueue: () => boolean;
  /** Lets a region attack call and train the regiments it runs short of. */
  sendGameMessage?: (payload: unknown) => boolean;
  attackQueueFailureReason: (tile: Tile) => string;
  pushFeed: (message: string, type?: "combat" | "mission" | "error" | "info" | "alliance" | "tech", severity?: "info" | "success" | "warn" | "error") => void;
  showCaptureAlert: (title: string, detail: string, tone?: "error" | "success" | "warn") => void;
  hideTileActionMenu: () => void;
  renderHud?: () => void;
  /** The visible connected enemy region of a tapped tile (client-connected-region.ts); without it there is no scope switch. */
  regionKeysFor?: (tile: Tile) => string[];
  /** Test seam for the supply-trade confirm; defaults to the break-pact sheet. */
  showSupplyTradeSheet?: SupplyTradeSheet;
};

type EffortState = Pick<ClientState, "tiles" | "me" | "manpowerCap" | "attackCommitByTargetKey"> & Partial<Pick<ClientState, "domainIds">>;

const percent = (chance: number | undefined): string | undefined => (chance == null ? undefined : `${Math.round(chance * 100)}%`);

type PreviewDeps = Pick<AttackLaunchDeps, "keyFor" | "pickOriginForTarget">;

// The tile whose odds the open effort sheet shows. The tile menu closes when
// the sheet opens, and the attack preview's keepalive (client-attack-preview-
// keepalive-ticker.ts) only refreshed the open menu's tile -- so the cached
// preview aged out (5s TTL) under the sheet and every effort read the same
// stale or missing odds (2026-11-26 playtest: "Normal / Extra / Double all
// showed 37%"; the region sheet's win chance vanished after Double).
let sheetTargetKey: string | undefined;

/** The tile the open Launch Attack effort sheet shows odds for, if any. */
export const attackEffortSheetTargetKey = (): string | undefined => sheetTargetKey;

/**
 * Win chance at a commitment from the server preview, scaled per effort (a regiment battle has its own odds). Keeps
 * the last base it saw, so a preview refresh in flight doesn't blank the odds
 * or freeze them at another effort's value.
 */
const stickyCommitWinChance = (state: ClientState, tile: Tile, deps: PreviewDeps): ((commitManpower: number) => number | undefined) => {
  const lastBase = new Map<string, number>();
  return (commitManpower) => attackOddsAtCommit(state, tile, commitManpower, deps, lastBase);
};

const trackSheetTarget = (shown: boolean, deps: PreviewDeps, tile: Tile | undefined): void => {
  sheetTargetKey = shown && tile ? deps.keyFor(tile.x, tile.y) : undefined;
};

/** Records the chosen commitment, or clears a stale one when the player stayed at the floor. Light (1:1) is below it. */
const recordCommit = (state: EffortState, tile: Tile, commitManpower: number): void => {
  if (commitManpower !== attackEffortFloorForTarget(tile, state)) setAttackCommit(state, tile.x, tile.y, commitManpower);
  else clearAttackCommit(state, tile.x, tile.y);
};

/**
 * Opens the single-target effort sheet for an eligible tile. Returns false
 * (and does nothing) when the tile isn't eligible or no sheet could be shown
 * -- the caller then proceeds exactly as before, at the floor.
 */
export const promptAttackEffortForTarget = (
  state: ClientState,
  tile: Tile | undefined,
  options: {
    title: string;
    confirmLabel: string;
    onConfirm: (commitManpower: number | undefined) => void;
    placement?: LaunchFlagPlacement | undefined;
    targetScope?: EffortSheetScope | undefined;
    preset?: MusterCommitPreset | undefined;
  },
  deps: PreviewDeps
): boolean => {
  if (!isAttackEffortEligibleTarget(tile)) return false;
  const floor = attackEffortFloorForTarget(tile, state);
  const winChanceAt = stickyCommitWinChance(state, tile, deps);
  const origin = deps.pickOriginForTarget(tile.x, tile.y);
  // With regiments on, garrisoned enemy land is attacked in whole regiments: ratios, not a manpower slider.
  const inRegiments = regimentSizedAttackTarget(state.me, tile);
  const callAt = (ratio: number): RegimentCallPlan | undefined => regimentSheetCall(state, origin, tile, ratio, floor);
  const callFor = (commitManpower: number): RegimentCallPlan | undefined => callAt(regimentAttackRatio(commitManpower, floor));
  const lostLaunchLand = launchLandWatch([tile], deps.pickOriginForTarget);
  const handle = showEffortConfirmSheet({
    title: options.title,
    ...warSubtitle(state, [tile.ownerId]),
    floor,
    cap: Math.max(floor, state.manpowerCap),
    // The same slider the March sheet has (Playtest Run 7, PR 5): presets alone
    // stopped at Double (45%) while the flag sheet's slider reached 88%.
    ...(inRegiments ? { mode: "presets" as const, presetNote: regimentAttackPresetNote } : { mode: "slider" as const }),
    ...(options.targetScope ? { targetScope: options.targetScope } : {}),
    preset: options.preset ?? (inRegiments ? openingRegimentPreset(callAt) : undefined),
    // Regiments nothing can raise would leave the attack waiting for good.
    ...(inRegiments ? { goGate: (commitManpower: number) => gateOf(callFor(commitManpower)) } : {}),
    ...placementSheetOptions(options.placement),
    confirmLabel: options.confirmLabel,
    describe: (commitManpower) => {
      const winChance = percent(winChanceAt(commitManpower));
      const siege = winChance ? besiegedOddsSuffix(targetShowsBesieged(tile, state, attackPreviewBreakdownForTarget(state, tile, deps))) : "";
      return winChance ? `Win ${winChance}${siege}` : "";
    },
    // In regiments the sheet says one thing: how many go, or which are called and when they are here (owner 2026-12-27);
    // then only what makes the attack pointless: no launch land left, or land that can't be garrisoned.
    note: (commitManpower) => inRegiments
      ? attackSheetNotes({ lead: leadOf(callFor(commitManpower), state, origin, tile, regimentAttackRatio(commitManpower, floor)), warnings: [lostLaunchLand()], facts: [rivalReachLandNote(state, [tile])] })
      : attackSheetNotes({
        lead: [attackSpendLine([commitManpower]), rivalReachLandNote(state, [tile])],
        warnings: [
          lostLaunchLand() || launchTileRiskNote(state.me, origin, tile, winChanceAt(commitManpower)),
          marchingFlagDrainNote(state, [{ target: tile, origin, commit: commitManpower }]),
          integrityAfterCaptureLine(state, [tile])
        ],
        facts: [
          campRewardNote(state, [tile]),
          attackFlagFillNote(state, origin, tile, commitManpower),
          attackFlagHoldsNote(state, origin, tile, commitManpower),
          nearbyWarGrowthLine(state, fightPoints([tile], deps), deps.keyFor)
        ]
      }),
    onConfirm: (commitManpower) => {
      sheetTargetKey = undefined;
      options.placement?.apply();
      options.onConfirm(commitManpower !== floor ? commitManpower : undefined);
    },
    onCancel: () => {
      sheetTargetKey = undefined;
    }
  });
  trackSheetTarget(handle !== undefined, deps, tile);
  return handle !== undefined;
};

const launchTitle = (scope: AttackLaunchScope, count: number): string => (scope === "region" ? `Attack region · ${count} tiles` : `Attack ${count} tiles`);

// Skips tiles an own attack is already heading for: a connected-region or
// bulk launch would otherwise re-send them and be refused LOCKED.
const enemyTargetKeys = (state: EffortState & AttackEnRouteState, targetKeys: string[], deps: Pick<AttackLaunchDeps, "isTileOwnedByAlly">): string[] =>
  targetKeys.filter((k) => {
    const t = state.tiles.get(k);
    return Boolean(t && t.terrain === "LAND" && t.ownerId && t.ownerId !== state.me && !deps.isTileOwnedByAlly(t) && !hasOwnAttackEnRoute(state, t.x, t.y));
  });

const queueAndReport = (
  state: ClientState,
  enemyKeys: string[],
  request: { scope: AttackLaunchScope; selected: Tile | undefined },
  deps: AttackLaunchDeps,
  effort: number
): void => {
  // Battles first: open land would wear down the regiments they need.
  const isBattle = (key: string): boolean => { const tile = state.tiles.get(key); return tile !== undefined && regimentSizedAttackTarget(state.me, tile); };
  const out = deps.queueSpecificTargets([...enemyKeys.filter(isBattle), ...enemyKeys.filter((key) => !isBattle(key))]);
  if (out.queued > 0) {
    deps.processActionQueue();
    followRegionAttack(state, { targetKeys: enemyKeys, queuedKeys: out.queuedKeys, effort }, deps);
    const where = request.scope === "region" ? " across the connected region" : "";
    deps.pushFeed(`Queued ${out.queued} attacks${where}${out.skipped > 0 ? ` (${out.skipped} more once you reach them)` : ""}.`, "combat", "info");
    return;
  }
  const failureMessage =
    request.scope !== "bulk" && request.selected
      ? deps.attackQueueFailureReason(request.selected)
      : request.scope === "region"
        ? "Cannot attack this connected region right now."
        : "Cannot launch attack for one or more selected tiles.";
  deps.showCaptureAlert(request.scope === "region" ? "Connected region attack failed" : "Attack failed", failureMessage, "warn");
  deps.pushFeed(failureMessage, "combat", "error");
};

/**
 * Multi-target sheet: presets only, each eligible target gets its own floor
 * times the chosen multiplier. It shows the lowest win chance among all the
 * targets at that preset (client-attack-odds.ts), so Extra/Double visibly buy
 * something (2026-11-12 playtest: "Double didn't change the win %") and the
 * odds are never just the tapped tile's while a defended tile in the attack is
 * far weaker (2026-11-28 playtest: tile 100%, dock 37%, the dock's attack failed).
 */
const promptBulkEffort = (
  state: ClientState,
  eligible: Tile[],
  title: string,
  onConfirm: (preset: MusterCommitPreset) => void,
  focus?: { tile: Tile | undefined; deps: PreviewDeps; targets: Tile[] },
  placement?: LaunchFlagPlacement,
  targetScope?: EffortSheetScope,
  initialPreset?: MusterCommitPreset
): boolean => {
  const focusTile = focus?.tile && eligible.includes(focus.tile) ? focus.tile : undefined;
  const targets = focus?.targets ?? eligible;
  // Defended targets first: they are the ones whose odds can be low, so they are the ones kept fresh.
  const anchor = focusTile ?? eligible[0];
  if (focus && anchor) watchAttackOdds(focus.deps.keyFor(anchor.x, anchor.y), [...eligible, ...targets.filter((t) => !eligible.includes(t))].map((t) => focus.deps.keyFor(t.x, t.y)));
  // Each target's last base odds, for as long as this sheet is open (bounded by its targets).
  const lastBase = new Map<string, number>();
  const weakestAt = (preset: MusterCommitPreset): WeakestOdds => focus
    ? weakestAttackOdds(state, targets, (tile) => (eligible.includes(tile) ? musterCommitPresetAmount(preset, attackEffortFloorForTarget(tile, state)) : undefined), focus.deps, lastBase)
    : { pending: 0 };
  // Regiments on and every target garrisoned enemy land: the server sends whole regiments, so ratios.
  const inRegiments = eligible.length > 0 && eligible.every((tile) => regimentSizedAttackTarget(state.me, tile));
  const spendsFor = (preset: MusterCommitPreset): number[] =>
    targets.map((tile) =>
      eligible.includes(tile) ? musterCommitPresetAmount(preset, attackEffortFloorForTarget(tile, state)) : attackEffortFloorForTarget(tile, state));
  const growthLine = focus ? nearbyWarGrowthLine(state, fightPoints(targets, focus.deps), focus.deps.keyFor) : "";
  const reachLine = rivalReachLandNote(state, targets);
  const lostLaunchLand = launchLandWatch(targets, focus?.deps.pickOriginForTarget ?? (() => undefined));
  const minFloor = Math.min(...eligible.map(tile => attackEffortFloorForTarget(tile, state)));
  // The fill line follows one flag: the tapped tile's when it is one of the targets, else the first.
  const fillTile = focusTile ?? eligible[0];
  const fillOrigin = fillTile && focus ? focus.deps.pickOriginForTarget(fillTile.x, fillTile.y) : undefined;
  const fillNotes = (preset: MusterCommitPreset): string[] => {
    if (!fillTile) return [];
    const commit = musterCommitPresetAmount(preset, attackEffortFloorForTarget(fillTile, state));
    return [attackFlagFillNote(state, fillOrigin, fillTile, commit), attackFlagHoldsNote(state, fillOrigin, fillTile, commit)];
  };
  const callAt = (ratio: number): RegimentCallPlan | undefined =>
    fillTile && focus ? regimentSheetCall(state, fillOrigin, fillTile, ratio, attackEffortFloorForTarget(fillTile, state)) : undefined;
  const callFor = (preset: MusterCommitPreset | undefined): RegimentCallPlan | undefined => callAt(regimentEffortRatioFor(preset ?? "normal"));
  const handle = showEffortConfirmSheet({
    title,
    ...warSubtitle(state, eligible.map((tile) => tile.ownerId)),
    floor: minFloor,
    cap: Math.max(minFloor, state.manpowerCap),
    mode: "presets",
    ...(inRegiments ? { presetNote: regimentAttackPresetNote } : {}),
    preset: initialPreset ?? (inRegiments ? openingRegimentPreset(callAt) : undefined),
    ...(inRegiments ? { goGate: (_commit: number, preset: MusterCommitPreset | undefined) => gateOf(callFor(preset)) } : {}),
    ...(targetScope ? { targetScope } : {}),
    ...placementSheetOptions(placement),
    confirmLabel: "Attack",
    describe: (_commit, preset) => weakestOddsText(weakestAt(preset ?? "normal")),
    note: (_commit, preset) => {
      if (focus && flagsFillFromRegimentsOnly()) {
        const at = preset ?? "normal";
        const commits = spendsFor(at);
        return attackSheetNotes({ lead: [regionRegimentsLine(state, fillOrigin, targets.map((tile, i) => ({ tile, commit: commits[i]! })))], warnings: [lostLaunchLand()], facts: [reachLine] });
      }
      const weakest = weakestAt(preset ?? "normal").weakest;
      const risky = weakest?.tile ?? fillTile;
      const riskOrigin = risky && focus ? focus.deps.pickOriginForTarget(risky.x, risky.y) : undefined;
      const spends = spendsFor(preset ?? "normal");
      return attackSheetNotes({
        lead: [attackSpendLine(spends), reachLine],
        warnings: [
          lostLaunchLand() || launchTileRiskNote(state.me, riskOrigin, risky, weakest?.winChance),
          attackShortfallLine(state, spends),
          focus ? marchingFlagDrainNote(state, strikesFor(targets, spends, focus.deps)) : ""
        ],
        facts: [...fillNotes(preset ?? "normal"), campRewardNote(state, targets), growthLine]
      });
    },
    onConfirm: (_commit, preset) => {
      sheetTargetKey = undefined;
      placement?.apply();
      onConfirm(preset ?? "normal");
    },
    onCancel: () => {
      sheetTargetKey = undefined;
    }
  });
  if (focus) trackSheetTarget(handle !== undefined, focus.deps, anchor);
  return handle !== undefined;
};

/**
 * The Launch Attack / Attack Connected Region tile-menu handler (single, bulk
 * and region). When any target belongs to a House the player trades with, it
 * first asks to confirm that the attack ends those supply trades — a sheet,
 * so it shows on touch and in every HUD, unlike a row tooltip. Then opens the
 * effort sheet when any target is effort-eligible, otherwise queues at once.
 */
export const launchAttacksWithEffort = (
  state: ClientState,
  request: { targetKeys: string[]; scope: AttackLaunchScope; selected: Tile | undefined },
  deps: AttackLaunchDeps
): void => {
  const enemyKeys = enemyTargetKeys(state, request.targetKeys, deps);
  deps.hideTileActionMenu();
  const owners = enemyKeys.map((k) => state.tiles.get(k)?.ownerId);
  const launch = (): void => launchWithEffort(state, request, enemyKeys, deps);
  confirmSupplyTradeEnd(supplyTradeAttackWarningsForTargets(state, owners), "Attack", launch, deps.showSupplyTradeSheet);
};

const launchWithEffort = (
  state: ClientState,
  request: { targetKeys: string[]; scope: AttackLaunchScope; selected: Tile | undefined },
  enemyKeys: string[],
  deps: AttackLaunchDeps,
  preset?: MusterCommitPreset
): void => {
  const enemyTiles = enemyKeys.map((k) => state.tiles.get(k)).filter((tile): tile is Tile => tile !== undefined);
  const eligible = enemyTiles.filter((tile) => isAttackEffortEligibleTarget(tile));
  // Asked last, with the odds seen: asked first, it had to be answered blind (playtest 2026-12-31, pt-grandparent).
  const launch = (effort = 1): void =>
    confirmProtectionEnd(state, enemyTiles.map((tile) => tile.ownerId), "Attack", () => queueAndReport(state, enemyKeys, request, deps, effort), deps.showSupplyTradeSheet);
  const focus = request.selected ? state.tiles.get(deps.keyFor(request.selected.x, request.selected.y)) : undefined;
  const placement = launchFlagPlacement(state, enemyTiles, focus, deps.pickOriginForTarget);
  const targetScope = scopeSwitch(state, request, focus, deps);
  if (eligible.length === 0) {
    // attackCommitForTarget already ignores ineligible targets; clearing too
    // means a tile that later settles can't revive an old choice.
    for (const t of enemyTiles) clearAttackCommit(state, t.x, t.y);
    // A fight that can fail gets a confirm with the odds and the risk: on a phone the region row's detail is
    // never seen (first-15 round 2), and a lone Insurgent camp otherwise fired with no battle preview at all.
    const confirmRisk = attackMayFail(state, enemyTiles, deps);
    // The orders row alone doesn't open the sheet: a plain attack with one flag spot still fires at once.
    if (!(placement?.sheet || confirmRisk) || !promptPlainAttackConfirm(state, enemyTiles, request, placement, launch, deps, targetScope)) {
      // No sheet, so no "Then the flag" row: the new flag offers Give orders once its attack has gone out.
      placement?.promptForOrders();
      launch();
    }
    return;
  }
  if (enemyKeys.length === 1 && eligible.length === 1) {
    const tile = eligible[0]!;
    const shown = promptAttackEffortForTarget(
      state,
      tile,
      {
        title: `Attack (${tile.x}, ${tile.y})`,
        confirmLabel: "Attack",
        placement,
        targetScope,
        preset,
        onConfirm: (commitManpower) => {
          recordCommit(state, tile, commitManpower ?? attackEffortFloorForTarget(tile, state));
          launch();
        }
      },
      deps
    );
    if (!shown) launch();
    return;
  }
  const title = launchTitle(request.scope, enemyKeys.length);
  const shown = promptBulkEffort(state, eligible, title, (preset) => {
    const multiplier = MUSTER_COMMIT_PRESET_MULTIPLIERS[preset];
    for (const tile of eligible) recordCommit(state, tile, Math.ceil(attackEffortFloorForTarget(tile, state) * multiplier));
    launch(multiplier);
  }, { tile: focus, deps, targets: enemyTiles }, placement, targetScope, preset);
  if (!shown) launch();
};

/**
 * The sheet for targets where extra manpower buys nothing (barbarians, plain
 * frontier): where to raise a new flag when the attack would raise one, and
 * the attack's lowest odds with the launch-tile risk when a fight can fail.
 */
const promptPlainAttackConfirm = (
  state: ClientState,
  targets: Tile[],
  request: { scope: AttackLaunchScope },
  placement: LaunchFlagPlacement | undefined,
  launch: () => void,
  deps: PreviewDeps,
  targetScope?: EffortSheetScope
): boolean => {
  const only = targets.length === 1 ? targets[0] : undefined;
  const first = targets[0];
  const origin = first ? deps.pickOriginForTarget(first.x, first.y) : undefined;
  const lastBase = new Map<string, number>();
  const odds = (): WeakestOdds => weakestAttackOdds(state, targets, () => undefined, deps, lastBase);
  const growthLine = nearbyWarGrowthLine(state, fightPoints(targets, deps), deps.keyFor);
  const reachLine = rivalReachLandNote(state, targets);
  const lostLaunchLand = launchLandWatch(targets, deps.pickOriginForTarget);
  if (first && targets.length > 1) watchAttackOdds(deps.keyFor(first.x, first.y), targets.map((t) => deps.keyFor(t.x, t.y)));
  const handle = showEffortConfirmSheet({
    title: only ? `Attack (${only.x}, ${only.y})` : launchTitle(request.scope, targets.length),
    ...warSubtitle(state, targets.map((tile) => tile.ownerId)),
    floor: 1,
    cap: Math.max(1, state.manpowerCap),
    mode: "none",
    ...(targetScope ? { targetScope } : {}),
    ...placementSheetOptions(placement),
    confirmLabel: "Attack",
    describe: () => (targets.length > 1 ? weakestOddsText(odds()) : singleOddsText(odds())),
    note: () => {
      if (flagsFillFromRegimentsOnly()) {
        const costs = targets.map((tile) => ({ tile, commit: attackEffortFloorForTarget(tile, state) }));
        const line = only ? plainTileRegimentLine(state, origin, costs[0]!) : regionRegimentsLine(state, origin, costs);
        return attackSheetNotes({ lead: [line], warnings: [lostLaunchLand()], facts: [reachLine] });
      }
      const risky = odds().weakest;
      const riskOrigin = risky ? deps.pickOriginForTarget(risky.tile.x, risky.tile.y) : origin;
      const spends = targets.map((tile) => attackEffortFloorForTarget(tile, state));
      return attackSheetNotes({
        lead: [attackSpendLine(spends), reachLine],
        warnings: [
          lostLaunchLand(),
          targets.length > 1 ? attackShortfallLine(state, spends) : "",
          launchTileRiskNote(state.me, riskOrigin, risky?.tile ?? first, risky?.winChance),
          marchingFlagDrainNote(state, strikesFor(targets, spends, deps))
        ],
        facts: [
          campRewardNote(state, targets),
          first ? attackFlagFillNote(state, origin, first, attackEffortFloorForTarget(first, state)) : "",
          first ? attackFlagHoldsNote(state, origin, first, attackEffortFloorForTarget(first, state)) : "",
          growthLine
        ]
      });
    },
    onConfirm: () => {
      sheetTargetKey = undefined;
      placement?.apply();
      launch();
    },
    onCancel: () => {
      sheetTargetKey = undefined;
    }
  });
  // The tile menu is closed under the sheet; tracking keeps the target's odds fresh while it is open.
  trackSheetTarget(handle !== undefined, deps, first);
  return handle !== undefined;
};

/** "Win 63%" for a lone target, which the battle screen reads as its odds; a loading line until they arrive. */
const singleOddsText = (odds: WeakestOdds): string =>
  odds.weakest ? `Win ${percent(odds.weakest.winChance)}` : odds.pending > 0 ? "Calculating win chance..." : "";

/**
 * This tile / All N connected, for a tapped tile (not a box selection) whose visible enemy region holds
 * more than one tile you can still attack. Picking the other choice reopens the sheet for its targets.
 */
const scopeSwitch = (
  state: ClientState,
  request: { scope: AttackLaunchScope; selected: Tile | undefined },
  focus: Tile | undefined,
  deps: AttackLaunchDeps
): EffortSheetScope | undefined => {
  if (request.scope === "bulk" || !focus || !deps.regionKeysFor) return undefined;
  const focusKey = deps.keyFor(focus.x, focus.y);
  const regionKeys = enemyTargetKeys(state, deps.regionKeysFor(focus), deps);
  if (regionKeys.length < 2 || !regionKeys.includes(focusKey)) return undefined;
  const choices: Array<{ scope: AttackLaunchScope; keys: string[]; label: string; detail: string }> = [
    { scope: "single", keys: [focusKey], label: "This tile", detail: `(${focus.x}, ${focus.y})` },
    { scope: "region", keys: regionKeys, label: `All ${regionKeys.length} connected`, detail: `${regionKeys.length} tiles` }
  ];
  return {
    choices,
    selected: request.scope === "region" ? 1 : 0,
    onSelect: (index, preset) => {
      const choice = choices[index];
      if (!choice) return;
      // The other choice may attack at once with no sheet (nothing to choose): this one must not stay open.
      hideEffortConfirmSheet();
      launchWithEffort(state, { targetKeys: choice.keys, scope: choice.scope, selected: focus }, choice.keys, deps, preset);
    }
  };
};
