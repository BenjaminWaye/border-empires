// Runtime for the battle screen. Attack from the action bar on a garrisoned
// tile opens the existing effort sheet; while it's open this screen shows the
// face-off and forwards Effort / Confirm / Back to the sheet's own buttons
// (the sheet still validates and sends). Confirm closes it with the camera
// left on the target, where the result lands as a map marker
// (client-combat-result-notifications.ts): first-15 r4, pt-warlord, the screen
// sat on "Confirm attack" after launch and the win only reached the Chronicle.
// The tracker's battle row reopens the live view of a fight under way, which
// then shows whether the tile fell. Frontier attacks never get here: the sheet
// only opens for garrisoned targets and fights that can be lost, such as an
// Insurgent camp (plain confirm, no effort choice).

import { crestFor } from "../client-house-crest/client-house-crest.js";
import { playerDisplayNameForOwnerFromState } from "../client-owner-name/client-owner-name.js";
import { latestOwnFight, ownFightAt } from "../client-detached-attacks/client-detached-attacks.js";
import type { ClientState } from "../client-state/client-state.js";
import type { CaptureCombatSnapshot, Tile, TileActionDef, TileCombatBreakdown, TileMenuView } from "../client-types.js";
import { battleLiveHtml, battlePreviewHtml, battleResultHtml, parseWinPct, sheetNotes, type BattleEffort, type BattleFlagOrder, type BattleFlagSpot, type BattleScope, type BattleSide } from "./client-hud-v2-battle.js";
import { BATTLE_ZOOM, closeUpOn, endCloseUp } from "./client-hud-v2-camera.js";
import { clearScreen, focusCamera, screen, setScreen, writeHtml, type HudV2Deps } from "./client-hud-v2-context.js";
import { captureIsBattle } from "./client-hud-v2-tracker.js";
import { breakdownMatchingOdds } from "./client-hud-v2-battle-odds.js";
import { winChanceAtCommit } from "../client-queue-logic/client-attack-preview-logic.js";
import { attackEffortFloorForTarget } from "../client-attack-commit/client-attack-commit.js";
import { regimentSizedAttackTarget } from "../client-regiments/client-regiments-attack-sheet.js";
import { PREVIEW_TIMED_OUT } from "../client-queue-logic/client-attack-preview-logic.js";
import { TARGET_OUT_OF_SIGHT } from "../client-queue-logic/client-queue-target-selection.js";
import { MUSTER_COMMIT_PRESET_MULTIPLIERS, musterCommitPresetAmount, type MusterCommitPreset } from "../client-muster-commit-tab/client-muster-commit-tab.js";

type BattleMode = "preview" | "live" | "settling" | "result";

type Battle = {
  mode: BattleMode;
  tileKey: string;
  coords: { x: number; y: number };
  title: string;
  defenderId: string;
  breakdown: TileCombatBreakdown | undefined;
  since: number;
  winPct: number | undefined;
  won?: boolean;
  headline?: string;
  detail?: string;
  manpowerLoss?: number | undefined;
  /** This fight's odds at the chosen effort, kept from the preview so the strengths shown after launch still explain them. */
  oddsChance?: number | undefined;
  /** Reopened mid-fight: strength and odds follow the capture's snapshot, which the server's locked result can replace. */
  fromSnapshot?: boolean;
  /** The capture alert (bad news) and the good-news record when the fight went live; only a newer one is this fight's result. */
  alertBefore?: ClientState["captureAlert"];
  offCardBefore?: ClientState["offCardAlert"];
};

/** A result is on the alert card (captureAlert) or recorded off-card in offCardAlert: every win, and a loss its map marker reports. */
type OutcomeAlert = { title: string; detail: string; until: number; tone: "success" | "warn" | "error"; manpowerLoss?: number; fromFeed?: boolean; focusX?: number; focusY?: number } | undefined;

/**
 * The fight's outcome, from the alert the game shows when a combat resolves -- never guessed from tile
 * ownership: a cancelled attack, a resync or a timeout also clear the capture, and ownership can land late.
 */
export const battleOutcomeFromAlert = (
  alert: OutcomeAlert,
  before: OutcomeAlert,
  nowMs: number
): { won: boolean; headline: string; detail: string; manpowerLoss: number | undefined } | undefined => {
  // A mirrored feed warning (client-feed-alert-surface.ts) is never a fight's outcome.
  if (!alert || alert === before || alert.until <= nowMs || alert.fromFeed) return undefined;
  return { won: alert.tone === "success", headline: alert.title, detail: alert.detail, manpowerLoss: alert.manpowerLoss };
};

/**
 * This fight's outcome from either record. A record about another tile (a hostile flag, another fight) is never
 * this fight's result; when both are still new, the later one.
 */
export const battleOutcomeFromState = (
  state: Pick<ClientState, "captureAlert" | "offCardAlert">,
  before: { alert: ClientState["captureAlert"]; offCard: ClientState["offCardAlert"] },
  at: { x: number; y: number },
  nowMs: number
): ReturnType<typeof battleOutcomeFromAlert> => {
  const elsewhere = (a: OutcomeAlert): boolean => typeof a?.focusX === "number" && (a.focusX !== at.x || a.focusY !== at.y);
  const onCard = elsewhere(state.captureAlert) ? undefined : battleOutcomeFromAlert(state.captureAlert, before.alert, nowMs);
  const offCard = elsewhere(state.offCardAlert) ? undefined : battleOutcomeFromAlert(state.offCardAlert, before.offCard, nowMs);
  if (!onCard || !offCard) return onCard ?? offCard;
  return (state.offCardAlert?.until ?? 0) >= (state.captureAlert?.until ?? 0) ? offCard : onCard;
};

const flatSide = (effective: number): TileCombatBreakdown["attacker"] =>
  ({ base: effective, infrastructure: [], infrastructureMult: 1, effectiveBase: effective, battle: [], battleMult: 1, effective });

/**
 * Each side's strength for a fight already under way: the modifiers captured at launch with the snapshot's own
 * effective totals (the server's locked numbers once they land; the effort shows as its own row), else just
 * those totals (an attack sent without a fresh preview). Undefined when the attacker's strength isn't known; an
 * undefended target is a real 0.
 */
export const liveBattleBreakdown = (snapshot: CaptureCombatSnapshot | undefined, inRegiments = false): TileCombatBreakdown | undefined => {
  if (!snapshot || !(snapshot.attackerEffective > 0) || !(snapshot.defenderEffective >= 0)) return undefined;
  const { breakdown } = snapshot;
  // The locked strengths leave out the committed effort and any shield flag; the odds include both. A battle of
  // regiments is decided in rounds, so its strengths are shown as they are.
  const locked: TileCombatBreakdown = {
    winChance: snapshot.winChance,
    attacker: breakdown ? { ...breakdown.attacker, effective: snapshot.attackerEffective } : flatSide(snapshot.attackerEffective),
    defender: breakdown ? { ...breakdown.defender, effective: snapshot.defenderEffective } : flatSide(snapshot.defenderEffective)
  };
  return inRegiments ? locked : breakdownMatchingOdds(locked);
};

const isPreset = (key: string): key is MusterCommitPreset => Object.prototype.hasOwnProperty.call(MUSTER_COMMIT_PRESET_MULTIPLIERS, key);

/**
 * The preview's odds for this tile at the effort picked on the sheet: the same commit scaling the sheet's own win
 * chance uses (winChanceAtCommit). The server preview's breakdown is at the floor. Undefined without a breakdown.
 */
export const previewOddsAtEffort = (
  state: Pick<ClientState, "manpowerCap"> & Partial<Pick<ClientState, "domainIds">>,
  tile: Tile | undefined,
  breakdown: TileCombatBreakdown | undefined,
  efforts: readonly BattleEffort[]
): number | undefined => {
  if (!breakdown) return undefined;
  const active = efforts.find((e) => e.active);
  if (!tile || !active || !isPreset(active.key)) return breakdown.winChance;
  const floor = attackEffortFloorForTarget(tile, state);
  const commit = Math.min(Math.max(floor, state.manpowerCap), musterCommitPresetAmount(active.key, floor));
  return winChanceAtCommit(state, tile, breakdown.winChance, commit);
};

/** What pressing the tracker's battle row does with the screen that is up: keep this fight's view, or clear the way. */
export const battleRowPlan = (screenId: string | null, shownTileKey: string | undefined, captureKey: string): "keep" | "close" | "open" =>
  screenId === null ? "open" : screenId === "battle" && shownTileKey === captureKey ? "keep" : "close";

export const shownBattleTileKey = (): string | undefined => battle?.tileKey;

const ATTACK_CONTEXT_TTL_MS = 4_000;
/** How long after the capture clears to wait for its result before closing quietly. */
const SETTLE_TIMEOUT_MS = 4_000;
const SHEET = ".effort-confirm-overlay";

let attack: { tileKey: string; view: TileMenuView; at: number } | undefined;
let battle: Battle | undefined;
let battleDeps: HudV2Deps | undefined;
/** Set when the sheet was confirmed (its Go button or Enter), so closing it means "launched", not "backed out". */
let confirmed = false;

/** Tile menu titles end in "(x, y)"; the battle header shows coordinates on their own line. */
const stripCoords = (title: string): string => title.replace(/\s*\(-?\d+,\s*-?\d+\)\s*$/, "");

const BATTLE_SKELETON = `<div class="v2b-vignette" aria-hidden="true"></div><div class="v2b-stage" id="v2b-stage"></div>`;

export const battleOnBarAction = (actionId: TileActionDef["id"], view: TileMenuView, tileKey: string): void => {
  if (actionId === "launch_attack") attack = { tileKey, view, at: Date.now() };
};

/** The attack preview arrives after the first render; keep the latest odds for the open battle. */
export const battleOnMenuView = (view: TileMenuView, tileKey: string): void => {
  if (attack?.tileKey === tileKey) attack.view = view;
  if (battle?.tileKey === tileKey && view.combatBreakdown) battle.breakdown = view.combatBreakdown;
};

type NameState = Pick<ClientState, "me" | "meName" | "playerNames" | "leaderboard">;

/**
 * A side's display name: the Insurgents by that name whatever their stored profile says (older worlds kept
 * "Barbarians"), a House by its live name; `fallback` when it has none.
 */
export const battleSideName = (state: NameState, id: string, fallback = "Empire"): string =>
  id === state.me ? state.playerNames.get(id) ?? "You" : playerDisplayNameForOwnerFromState(state, id) ?? fallback;

/** The name already shows on the line below; repeating it here wrapped the role onto two lines on phones. */
export const DEFENDER_ROLE = "DEFENDING";

type SidesDeps = { state: HudV2Deps["state"]; ownerColor: HudV2Deps["ownerColor"] };

const sideFor = (deps: SidesDeps, id: string, role: string, sub: string, fallback?: string): BattleSide => ({
  id,
  name: battleSideName(deps.state, id, fallback),
  color: deps.ownerColor(id),
  crest: crestFor(deps.state, id),
  role,
  sub
});

const NO_ODDS = "No odds from here.";

/** Where this battle's attack comes from: its own capture, else the odds' launch tile. Never an expansion's (fast playtest run 14, pt-predator). */
const battleOrigin = (state: SidesDeps["state"], tileKey: string): { x: number; y: number } | undefined => {
  const { capture, attackPreview } = state;
  if (capture && `${capture.target.x},${capture.target.y}` === tileKey) return capture.origin;
  return attackPreview?.toKey === tileKey && attackPreview.fromKey !== tileKey ? state.tiles.get(attackPreview.fromKey) : undefined;
};

/** Both cards of a battle; exported for tests. */
export const battleSides = (deps: SidesDeps, b: Pick<Battle, "tileKey" | "defenderId">): { you: BattleSide; them: BattleSide } => {
  const tile = deps.state.tiles.get(b.tileKey);
  const origin = battleOrigin(deps.state, b.tileKey);
  const them = sideFor(deps, b.defenderId, DEFENDER_ROLE, tile?.ownershipState === "SETTLED" ? "Garrisoned" : "Holding ground", "Defender");
  return { you: sideFor(deps, deps.state.me, "YOU · ATTACKING", origin ? `From (${origin.x}, ${origin.y})` : ""), them };
};

/** Why the cards have no odds; undefined while they are only on their way. */
export const noOddsReason = (state: Pick<SidesDeps["state"], "tiles" | "attackPreview">, tileKey: string): string | undefined =>
  state.tiles.get(tileKey)?.fogged ? TARGET_OUT_OF_SIGHT : state.attackPreview?.toKey === tileKey && !state.attackPreview.valid && state.attackPreview.reason !== PREVIEW_TIMED_OUT ? NO_ODDS : undefined;

// Set while the scope switch swaps one effort sheet for another (closed, then reopened at once).
let sheetSwap = false;

const onSheetOpened = (deps: HudV2Deps): void => {
  if (sheetSwap && battle) {
    sheetSwap = false;
    renderBattle(deps);
    return;
  }
  sheetSwap = false;
  if (!attack || Date.now() - attack.at > ATTACK_CONTEXT_TTL_MS) return;
  if (screen.id !== null && screen.id !== "battle") return;
  const tile: Tile | undefined = deps.state.tiles.get(attack.tileKey);
  if (!tile?.ownerId) return;
  battle = {
    mode: "preview",
    tileKey: attack.tileKey,
    coords: { x: tile.x, y: tile.y },
    title: stripCoords(attack.view.title),
    defenderId: tile.ownerId,
    breakdown: attack.view.combatBreakdown,
    since: Date.now(),
    winPct: undefined
  };
  attack = undefined;
  confirmed = false;
  closeUpOn(deps, tile.x, tile.y, BATTLE_ZOOM);
  setScreen("battle", BATTLE_SKELETON);
  renderBattle(deps);
};

/** What the battle screen does when the effort sheet closes: launched stays on the target tile, backed out returns. */
export const sheetClosedPlan = (mode: BattleMode | undefined, launched: boolean): "ignore" | "close" | "close-on-tile" =>
  mode !== "preview" ? "ignore" : launched ? "close-on-tile" : "close";

const onSheetClosed = (): void => {
  if (sheetSwap && battle) return;
  const plan = sheetClosedPlan(battle?.mode, confirmed);
  if (plan !== "ignore") closeBattle(plan === "close-on-tile");
};

/** Watches for the effort sheet being added to / removed from the page. */
export const installBattleWatch = (deps: HudV2Deps): void => {
  battleDeps = deps;
  const isSheet = (node: Node): boolean => node instanceof HTMLElement && node.matches(SHEET);
  document.addEventListener("click", (event) => {
    if (event.target instanceof Element && event.target.closest(`${SHEET} [data-effort-go]`)) confirmed = true;
  }, true);
  document.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && document.querySelector(SHEET) && !(event.target instanceof HTMLButtonElement)) confirmed = true;
  }, true);
  new MutationObserver((records) => {
    for (const record of records) {
      if (Array.from(record.addedNodes).some(isSheet)) onSheetOpened(deps);
      if (Array.from(record.removedNodes).some(isSheet)) onSheetClosed();
    }
  }).observe(document.body, { childList: true });
};

/** The sheet's effort buttons, with the line under each. */
export const sheetEfforts = (root: ParentNode = document): BattleEffort[] =>
  Array.from(root.querySelectorAll<HTMLButtonElement>(`${SHEET} [data-effort-preset]`)).map((btn) => ({
    key: btn.dataset.effortPreset ?? "",
    label: btn.querySelector("span")?.textContent ?? btn.dataset.effortPreset ?? "",
    amount: Number(btn.dataset.effortAmount ?? 0),
    note: btn.querySelector("small")?.textContent ?? "",
    active: btn.classList.contains("is-active")
  }));

/** The sheet's This tile / All N connected switch (only there when the target has a connected region). */
export const sheetScopes = (root: ParentNode = document): BattleScope[] =>
  Array.from(root.querySelectorAll<HTMLButtonElement>(`${SHEET} [data-target-scope]`)).map((btn) => ({
    index: btn.dataset.targetScope ?? "",
    label: btn.querySelector(".effort-seg-name")?.textContent?.trim() ?? "",
    detail: btn.querySelector("small")?.textContent ?? "",
    active: btn.classList.contains("is-active")
  }));

/** The sheet's Flag distance switch (only there when the attack raises a new flag). */
export const sheetFlagSpots = (root: ParentNode = document): BattleFlagSpot[] =>
  Array.from(root.querySelectorAll<HTMLButtonElement>(`${SHEET} [data-flag-spot]`)).map((btn) => ({
    index: btn.dataset.flagSpot ?? "",
    label: btn.querySelector(".effort-seg-name")?.textContent?.trim() ?? "",
    detail: btn.querySelector("small")?.textContent ?? "",
    tone: btn.dataset.tone ?? "",
    hint: btn.title,
    active: btn.classList.contains("is-active")
  }));

/** The sheet's "Then the flag" row (only there when the attack raises a new flag). */
export const sheetFlagOrders = (root: ParentNode = document): BattleFlagOrder[] =>
  Array.from(root.querySelectorAll<HTMLButtonElement>(`${SHEET} [data-flag-order]`)).map((btn) => ({
    index: btn.dataset.flagOrder ?? "",
    label: btn.querySelector(".effort-seg-name")?.textContent?.trim() ?? "",
    hint: btn.title,
    active: btn.classList.contains("is-active")
  }));

// The fight on the battle screen's tile: the attack in the dispatch slot, or
// one that already left it once the server locked it (several attacks can
// resolve at once; see client-detached-attacks.ts).
const fightFor = (deps: HudV2Deps, b: Battle): NonNullable<ClientState["capture"]> | undefined =>
  ownFightAt(deps.state, b.coords.x, b.coords.y);

const captureMatches = (deps: HudV2Deps, b: Battle): boolean => Boolean(fightFor(deps, b));

const settle = (deps: HudV2Deps, b: Battle): void => {
  const outcome = battleOutcomeFromState(deps.state, { alert: b.alertBefore, offCard: b.offCardBefore }, b.coords, Date.now());
  if (!outcome) return;
  Object.assign(b, outcome, { mode: "result" as const, since: Date.now() });
};

/**
 * The odds from the tile's own menu, asked for until they land: that menu closes under this screen, so odds that came
 * after it opened never got here and both cards stayed on "Reading the odds…" (fast playtest run 10, pt-predator).
 */
export const previewBreakdownNow = (deps: Pick<HudV2Deps, "state" | "actionFlow">, tileKey: string): TileCombatBreakdown | undefined => {
  const tile = deps.state.tiles.get(tileKey);
  return tile && deps.actionFlow.tileMenuViewForTile(tile).combatBreakdown;
};

export const renderBattle = (deps: HudV2Deps): void => {
  const b = battle;
  if (!b || screen.id !== "battle") return;
  const now = Date.now();
  if (b.mode === "live" && !captureMatches(deps, b)) {
    b.mode = "settling";
    b.since = now;
  }
  if (b.mode === "settling") {
    settle(deps, b);
    if (b.mode === "settling" && now - b.since > SETTLE_TIMEOUT_MS) {
      closeBattle();
      return;
    }
  }
  const { you, them } = battleSides(deps, b);
  const target = deps.state.tiles.get(b.tileKey);
  const inRegiments = target !== undefined && regimentSizedAttackTarget(deps.state.me, target);
  if (b.mode === "preview") {
    const info = document.querySelector(`${SHEET} [data-effort-info]`)?.textContent;
    b.winPct = parseWinPct(info) ?? b.winPct;
    const value = Number(document.querySelector(`${SHEET} [data-effort-value]`)?.textContent ?? NaN);
    const efforts = sheetEfforts();
    b.breakdown = previewBreakdownNow(deps, b.tileKey) ?? b.breakdown;
    b.oddsChance = previewOddsAtEffort(deps.state, deps.state.tiles.get(b.tileKey), b.breakdown, efforts);
    // An attack in whole regiments isn't decided by these strengths alone, so no made-up "Effort" row bends them to its odds.
    // Two rows, so a shield never hides inside the effort: the server's odds at the floor first (any gap is the
    // enemy's shield flag), then the chosen effort on top of them.
    const breakdown = inRegiments ? b.breakdown : breakdownMatchingOdds(breakdownMatchingOdds(b.breakdown), b.oddsChance, "Effort");
    // Why the sheet holds Go (regiments nothing can raise) reads here too, with Confirm held.
    const held = document.querySelector<HTMLButtonElement>(`${SHEET} [data-effort-go]`)?.disabled === true;
    const notes = sheetNotes([`${SHEET} [data-effort-fill]`, `${SHEET} [data-effort-gate]:not([hidden])`].map((selector) => document.querySelector(selector)?.textContent).filter(Boolean).join("\n"));
    writeHtml("v2b-stage", battlePreviewHtml({ title: b.title, coords: b.coords, you, them, breakdown, winPct: b.winPct, efforts, commit: Number.isFinite(value) ? value : undefined, flagSpots: sheetFlagSpots(), flagOrders: sheetFlagOrders(), scopes: sheetScopes(), notes, held, noOdds: noOddsReason(deps.state, b.tileKey) }));
    return;
  }
  if (b.mode === "live" || b.mode === "settling") {
    const c = fightFor(deps, b);
    if (b.fromSnapshot && c?.combatSnapshot) {
      b.breakdown = liveBattleBreakdown(c.combatSnapshot, inRegiments) ?? b.breakdown;
      b.oddsChance = c.combatSnapshot.winChance;
      b.winPct = Math.round(c.combatSnapshot.winChance * 100);
    }
  }
  const base = { title: b.title, coords: b.coords, you, them, breakdown: inRegiments ? b.breakdown : breakdownMatchingOdds(b.breakdown, b.oddsChance) };
  if (b.mode === "live" || b.mode === "settling") {
    const c = fightFor(deps, b);
    const total = c ? Math.max(1, Math.round((c.resolvesAt - c.startAt) / 1000)) : 1;
    const left = c ? Math.max(0, Math.ceil((c.resolvesAt - now) / 1000)) : 0;
    writeHtml("v2b-stage", battleLiveHtml({ ...base, winPct: b.winPct, secondsLeft: left, totalSeconds: total }));
    return;
  }
  writeHtml("v2b-stage", battleResultHtml({ ...base, won: b.won ?? false, headline: b.headline ?? "", detail: b.detail ?? "", manpowerLoss: b.manpowerLoss }));
};

/** `keepPosition` leaves the camera on the tile (Show tile) instead of returning to the earlier view. */
export const closeBattle = (keepPosition = false): void => {
  battle = undefined;
  if (battleDeps) endCloseUp(battleDeps, keepPosition);
  if (screen.id === "battle") clearScreen();
};

/**
 * The fight the tracker's "Battle at" row points at: any capture the tracker calls a battle (the server does not
 * always send actionType, but a combat snapshot means a fight), on a tile that is not already yours. The tile may
 * not be loaded; the view then names the defender generically.
 */
export const liveBattleTarget = (
  state: Pick<ClientState, "capture" | "detachedAttacksByCommandId" | "tiles" | "me">
): { x: number; y: number; tile: Tile | undefined } | undefined => {
  const c = latestOwnFight(state);
  if (!c || !captureIsBattle(c)) return undefined;
  const tile = state.tiles.get(`${c.target.x},${c.target.y}`);
  if (tile?.ownerId === state.me) return undefined;
  return { x: c.target.x, y: c.target.y, tile };
};

/** Re-open the live view from the tracker's battle row; the caller closes any other screen first. */
export const reopenLiveBattle = (deps: HudV2Deps): boolean => {
  const target = liveBattleTarget(deps.state);
  const c = target ? ownFightAt(deps.state, target.x, target.y) : undefined;
  if (!target || !c) return false;
  const plan = battleRowPlan(screen.id, battle?.tileKey, `${target.x},${target.y}`);
  if (plan !== "open") return plan === "keep";
  const { x, y, tile } = target;
  battle = {
    mode: "live",
    alertBefore: deps.state.captureAlert,
    offCardBefore: deps.state.offCardAlert,
    tileKey: `${x},${y}`,
    coords: { x, y },
    title: tile ? stripCoords(deps.actionFlow.tileMenuViewForTile(tile).title) : "Battle",
    defenderId: tile?.ownerId ?? c.combatSnapshot?.defenderOwnerId ?? "",
    breakdown: liveBattleBreakdown(c.combatSnapshot),
    fromSnapshot: true,
    since: Date.now(),
    winPct: c.combatSnapshot ? Math.round(c.combatSnapshot.winChance * 100) : undefined
  };
  closeUpOn(deps, x, y, BATTLE_ZOOM);
  setScreen("battle", BATTLE_SKELETON);
  renderBattle(deps);
  return true;
};

const clickSheet = (selector: string): void => document.querySelector<HTMLButtonElement>(`${SHEET} ${selector}`)?.click();

/** Clicks inside the battle screen; true when handled. */
export const battleClick = (deps: HudV2Deps, target: Element): boolean => {
  const effort = target.closest<HTMLElement>("[data-v2-battle-effort]");
  if (effort) {
    clickSheet(`[data-effort-preset="${effort.dataset.v2BattleEffort ?? ""}"]`);
    renderBattle(deps);
    return true;
  }
  const scope = target.closest<HTMLElement>("[data-v2-battle-scope]");
  if (scope && !scope.classList.contains("v2b-effort-on")) {
    // The switch reopens the sheet for the other targets: the battle screen stays up across the swap. When
    // no sheet comes back the other choice attacked at once (nothing to choose), so the screen closes as launched.
    clickSheet(`[data-target-scope="${scope.dataset.v2BattleScope ?? ""}"]`);
    sheetSwap = document.querySelector(SHEET) !== null;
    if (!sheetSwap) confirmed = true;
    return true;
  }
  if (scope) return true;
  const spot = target.closest<HTMLElement>("[data-v2-battle-flag-spot]");
  if (spot) {
    clickSheet(`[data-flag-spot="${spot.dataset.v2BattleFlagSpot ?? ""}"]`);
    renderBattle(deps);
    return true;
  }
  const flagOrder = target.closest<HTMLElement>("[data-v2-battle-flag-order]");
  if (flagOrder) {
    clickSheet(`[data-flag-order="${flagOrder.dataset.v2BattleFlagOrder ?? ""}"]`);
    renderBattle(deps);
    return true;
  }
  if (target.closest("[data-v2-battle-go]")) {
    clickSheet("[data-effort-go]");
    return true;
  }
  if (target.closest("[data-v2-battle-cancel]")) {
    clickSheet("[data-effort-cancel]");
    closeBattle();
    return true;
  }
  if (target.closest("[data-v2-battle-abort]")) {
    deps.actionFlow.cancelOngoingCapture();
    closeBattle();
    return true;
  }
  if (target.closest("[data-v2-battle-show]") && battle) {
    const { x, y } = battle.coords;
    closeBattle(true);
    focusCamera(deps, x, y);
    deps.renderHud();
    return true;
  }
  return false;
};

/** Esc on the battle screen: the sheet handles its own Esc while it's open. */
export const battleEscape = (): void => {
  if (document.querySelector(SHEET)) return;
  closeBattle();
};
