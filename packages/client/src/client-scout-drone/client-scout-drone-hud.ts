// The scout drone's HUD at the bottom of the screen, one slot for three moments (docs/explore-scout-plan.md §13):
// - planning: the dock (client-scout-drone-dock.ts);
// - idle with a charge ready, in the player's first days (client-scout-explore-offer-window.ts): the same pill
//   offers the drone ("Explore 3/8"); tapping it opens a plan; with every charge out it stays, greyed, with
//   the wait for the next charge ("next in 3h 58m");
// - flying: a pill with the drone and the time until it is back; tapping it frames the drone;
// - landed: the report card, what the flight found as icons with counts (each tappable to frame its finds).
// While any of them is up, the body carries `scout-focus`, which tucks away the House charges speech bubble
// (client-scout-drone-hud.css): first-time players found the landing report buried under it (player review
// 2026-11-21). The guide card stays and moves off the pill and report (tutorial-guide-placement.ts).
import { watchingOwnFight } from "../client-house-charges/client-watching-fight.js";
import { noteScoutReportShownHere } from "./client-scout-drone-seen-reports.js";
import { syncScoutCampLeadRelease } from "./client-scout-drone-camp-release.js";
import { WORLD_HEIGHT, WORLD_WIDTH, scoutDronePositionAt, type ScoutFind } from "@border-empires/shared";
import { depositIconKey, resourceIconHtml } from "../client-resource-icons/client-resource-icons.js";
import type { ClientState } from "../client-state/client-state.js";
import { isMapUnobstructed } from "../client-map-unobstructed/client-map-unobstructed.js";
import { activeFullscreenCard } from "../client-fullscreen-card-queue/client-fullscreen-card-queue.js";
import { settleFreshPopup } from "../client-fresh-popup/client-fresh-popup.js";
import { noticesHeld } from "../client-notice-gate/client-notice-gate.js";
import { hudPanelOpen } from "./client-scout-drone-panel-open.js";
import { renderScoutDroneDock, scoutClock, type ScoutDockDeps } from "./client-scout-drone-dock.js";
import { canPlanScoutFlight, scoutChargesReady } from "./client-scout-drone-plan.js";
import { scoutChargeCount, scoutChargeRefillIn } from "./client-scout-drone-charge-status.js";
import { exploreOfferWindowOpen } from "./client-scout-explore-offer-window.js";
import { SCOUT_DRONE_ICON, SCOUT_FIND_ICONS, type ScoutFindKind } from "./client-scout-drone-icons.js";
import type { ScoutDroneLandingReport } from "./client-scout-drone-state.js";
import { SCOUT_FIND_LABEL as FIND_LABEL, pluralLabel as plural, scoutResourceLabel } from "./client-scout-drone-find-labels.js";
import { scoutReportChipPlaces } from "./client-scout-drone-find-places.js";
import { noteCaptureCardAutoHidden } from "../client-capture-effects/client-capture-ghost-tap.js";
import { renderScoutRefillNotice, scoutRefillChargeLabel, syncScoutRefillPulse } from "./client-scout-drone-refill-notice.js";
import "./client-scout-drone-hud.css";
import "../client-map-box/client-map-box.css";

export type ScoutHudDeps = ScoutDockDeps & {
  /** Centres the camera on a tile (focusCameraOnTile); `select: false` leaves the selection alone. */
  readonly focus: (x: number, y: number, options?: { select?: boolean }) => void;
};

const PILL_ID = "scout-drone-pill";
const CARD_ID = "scout-report-card";
/** On screen this long, a report counts as read. */
export const SCOUT_REPORT_READ_MS = 5_000;
/** A report nobody dismissed gives way after this long, so it never sits on the HUD for good. */
export const SCOUT_REPORT_CARD_MS = 90_000;

type Chip = {
  kind: ScoutFindKind | "resource-icon";
  count: number;
  label: string;
  html?: string;
  tone?: "warn";
  /** Town chip: how many of its towns gave back a drone charge ("+1 charge"). */
  paid?: number;
  /** The finds this chip stands for: tapping it frames them in turn (absent for the tiles count). */
  find?: { kind: ScoutFind["kind"]; resource?: string };
};

const escapeHtml = (text: string): string => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** The report's finds as chips: tiles explored, then the most valuable finds first, each resource on its own. */
export const scoutReportChips = (report: ScoutDroneLandingReport, nameOf?: (id: string) => string): Chip[] => {
  const chips: Chip[] = [];
  // Every flight uncovers map, so the card always has something to show, even on open sea (review 2026-11-21).
  if (report.explored) chips.push({ kind: "explored", count: report.explored, label: FIND_LABEL.explored });
  if (report.surveyBounty) chips.push({ kind: "coin", count: report.surveyBounty.coin, label: FIND_LABEL.coin });
  // First after the tiles: the rarest thing a drone can find.
  if (report.relics) chips.push({ kind: "relic", count: report.relics, label: plural(FIND_LABEL.relic, report.relics), find: { kind: "relic" } });
  const paid = Math.min(report.paidTowns ?? 0, report.towns);
  if (report.towns > 0) chips.push({ kind: "town", count: report.towns, label: plural(FIND_LABEL.town, report.towns), find: { kind: "town" }, ...(paid > 0 ? { paid } : {}) });
  if (report.docks > 0) chips.push({ kind: "dock", count: report.docks, label: plural(FIND_LABEL.dock, report.docks), find: { kind: "dock" } });
  if (report.waystations > 0) chips.push({ kind: "waystation", count: report.waystations, label: plural(FIND_LABEL.waystation, report.waystations), find: { kind: "waystation" } });
  // Each resource sighted gets its own chip, named, so no count is a vague catch-all (review 2026-11-21);
  // a resource without its own icon shows the gem. Older servers send only a total.
  const sighted = report.resourcesSighted ?? [];
  for (const { resource, count } of sighted.slice(0, 4)) {
    const label = scoutResourceLabel(resource);
    const find = { kind: "resource" as const, resource };
    // Deposit names map to their icon (FARM -> the food icon): Grain showed the gem (review round 8).
    const iconKey = depositIconKey(resource);
    chips.push(iconKey ? { kind: "resource-icon", count, label, html: resourceIconHtml(iconKey), find } : { kind: "resource", count, label, find });
  }
  if (sighted.length === 0 && report.resourceTiles > 0) chips.push({ kind: "resource", count: report.resourceTiles, label: FIND_LABEL.resource });
  // One House goes by its name: "Empire 1" told nobody whose land it was (round 7, pt-warlord).
  const [onlyHouse] = report.empiresSighted.length === 1 ? report.empiresSighted : [];
  if (report.empiresSighted.length > 0) chips.push({ kind: "empire", count: report.empiresSighted.length, label: (onlyHouse && nameOf?.(onlyHouse)) || plural(FIND_LABEL.empire, report.empiresSighted.length), tone: "warn", find: { kind: "empire" } });
  if (report.planetaryDefenseTiles > 0) chips.push({ kind: "defense", count: report.planetaryDefenseTiles, label: FIND_LABEL.defense, tone: "warn", find: { kind: "defense" } });
  return chips;
};

/** True while the report card should be on screen: not while planning or with a drone back in the air. */
export const scoutReportCardVisible = (state: Pick<ClientState, "scoutDroneReport" | "scoutDronePicking" | "scoutDroneFlight"> & Partial<Pick<ClientState, "outgoingMusterAttacksByTile">>, nowMs: number): boolean => {
  const report = state.scoutDroneReport;
  if (!report || state.scoutDronePicking.active || watchingOwnFight(state, nowMs) || nowMs - report.at >= SCOUT_REPORT_CARD_MS) return false;
  const flight = state.scoutDroneFlight;
  return !(flight && nowMs < flight.landsAt);
};

const chipHtml = (chip: Chip, i: number, framable: boolean): string => {
  const icon = chip.kind === "resource-icon" ? chip.html ?? "" : SCOUT_FIND_ICONS[chip.kind];
  const cls = `srs-chip${chip.tone ? ` is-${chip.tone}` : ""}${chip.kind === "explored" ? " is-explored" : ""}`;
  const inner = `<span class="srs-chip-row"><span class="srs-chip-icon">${icon}</span><b>${chip.kind === "explored" || chip.kind === "coin" ? "+" : ""}${chip.count}</b></span><span class="srs-chip-label">${escapeHtml(chip.label)}</span>${chip.paid ? `<span class="srs-chip-paid">${scoutRefillChargeLabel(chip.paid)}</span>` : ""}`;
  // A chip whose finds the flight reported (SCOUT_FINDS) is a button: tapping steps the camera through them
  // (player review 2026-11-21: "let me tap Fish 4 to see them").
  if (!chip.find || !framable) return `<span class="${cls}" style="--i:${i}">${inner}</span>`;
  const data = `data-find-kind="${chip.find.kind}"${chip.find.resource ? ` data-find-resource="${escapeHtml(chip.find.resource)}"` : ""}`;
  return `<button type="button" class="${cls} is-framable" style="--i:${i}" ${data} aria-label="Show ${escapeHtml(chip.label)} on the map">${inner}</button>`;
};

const reportCardHtml = (report: ScoutDroneLandingReport, nameOf: (id: string) => string, framable: (chip: Chip) => boolean): string => {
  const chips = scoutReportChips(report, nameOf);
  const body = chips.length > 0 ? chips.map((chip, i) => chipHtml(chip, i, framable(chip))).join("") : `<span class="srs-empty">Nothing new</span>`;
  // Says what happened, not just a name: "⟲ Red Reaper" read as one more find (Playtest Run 5, d3-1415-craftseeker).
  const turned = report.blockedBy ? `<span class="srs-turned">⟲ Turned back · ${escapeHtml(nameOf(report.blockedBy))} border</span>` : "";
  return `
    <div class="srs-card${chips.length > 0 ? " has-finds" : ""}" role="status">
      <span class="srs-drone" aria-hidden="true">${SCOUT_DRONE_ICON}</span>
      <div class="srs-finds">${body}${turned}</div>
      <button type="button" class="srs-close" aria-label="Close">✕</button>
    </div>`;
};

/** The "+N Tiles" figure counts up when the card opens: you watch the haul arrive (player review 2026-11-21). */
const countUp = (el: HTMLElement | null, target: number): void => {
  if (!el || target <= 0 || typeof requestAnimationFrame === "undefined") return;
  if (typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const start = performance.now();
  const step = (now: number): void => {
    const t = Math.min(1, (now - start - 250) / 900);
    if (!el.isConnected) return;
    el.textContent = `+${Math.round(target * (t <= 0 ? 0 : 1 - (1 - t) ** 3))}`;
    if (t < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
};

const ensure = (id: string): HTMLElement => {
  let el = document.getElementById(id);
  if (!el) {
    el = document.createElement("div");
    el.id = id;
    document.body.appendChild(el);
  }
  return el;
};

const hide = (id: string): void => {
  const el = document.getElementById(id);
  if (el) el.style.display = "none";
};

/**
 * The report card closed (its ✕, or timed out): for a moment a map tap where it was is swallowed, the same
 * guard the capture card uses (client-capture-ghost-tap.ts). The ✕ tap's repeat, or a press that landed as
 * the card went, fell through to the fog under it and started a new plan (Playtest Run 5, d3-1135-spender).
 */
const guardClosedCard = (el: HTMLElement, nowMs: number): void => {
  const rect = el.getBoundingClientRect();
  noteCaptureCardAutoHidden(rect, nowMs);
};

let ticker: ReturnType<typeof setInterval> | undefined;
let current: { state: ClientState; deps: ScoutHudDeps } | undefined;
/** When a full-screen card covered the HUD (undefined while none does): the report's 90 s pause under it. */
let coveredSince: number | undefined;
/** Whether a card, screen or tile sheet covered the HUD last time: a report goes when one opens, not while it stays. */
let screenWasOver = false;

/** Nothing else holds the bottom slot, the House can send a drone, and it is the first days this season. */
const scoutOfferSlotOpen = (state: ClientState, nowMs: number): boolean =>
  !state.scoutDronePicking.active &&
  // Never while another map pick is armed: one armed pick at a time (client-scout-drone-picking.ts).
  !state.crystalTargeting.active &&
  !state.aetherWallTargeting.active &&
  !state.marchOriginPicking.active &&
  !state.musterMarchTargeting.active &&
  !state.buildingPlacement.active &&
  !(state.scoutDroneFlight && nowMs < state.scoutDroneFlight.landsAt) &&
  canPlanScoutFlight(state) &&
  exploreOfferWindowOpen(state, nowMs);

/**
 * "Drone ready": while a charge is ready, in the player's first days this season, and nothing else holds
 * the slot, the pill offers the drone, and tapping it opens a plan, so a player who never thought to tap
 * the fog sees there is a drone to send (player review 2026-11-21; the owner had the "tap here" marker on
 * the map removed). It used to need every charge unused, so it vanished after the first flight while
 * charges remained (four Run 4 personas); after the first days it steps aside (owner, Playtest Run 4).
 */
export const scoutDroneReadyToOffer = (state: ClientState, nowMs: number): boolean =>
  scoutOfferSlotOpen(state, nowMs) && scoutChargesReady(state, nowMs) > 0;

/**
 * Every charge out: the pill stays in the offer slot, greyed, with the wait for the next charge ("next in
 * 3h 58m"). Players saw the Explore pill vanish and never learned charges come back (owner, First-15 round 1).
 * Undefined while a charge is ready or the slot is taken.
 */
export const scoutDroneRefillToShow = (state: ClientState, nowMs: number): string | undefined =>
  scoutOfferSlotOpen(state, nowMs) ? scoutChargeRefillIn(state, nowMs) : undefined;

/** What the pill shows: the drone in flight, or the offer slot (a charge ready, or the wait for the next). */
type PillMode = "flight" | "offer";

const renderPill = (state: ClientState, deps: ScoutHudDeps, nowMs: number, cardUp: boolean): PillMode | undefined => {
  const flight = state.scoutDroneFlight;
  const flying = Boolean(flight && nowMs < flight.landsAt && !state.scoutDronePicking.active);
  const ready = !flying && !cardUp && scoutDroneReadyToOffer(state, nowMs);
  const refill = !flying && !ready && !cardUp ? scoutDroneRefillToShow(state, nowMs) : undefined;
  // A tile's menu owns the bottom while it is open: the pill sat over the AFC's action bar (2026-11-21).
  if ((!flying && !ready && refill === undefined) || state.tileActionMenu.visible) {
    hide(PILL_ID);
    return undefined;
  }
  const el = ensure(PILL_ID);
  if (!el.querySelector("button")) {
    el.innerHTML = `<button type="button" class="sdp-pill"><span class="sdp-drone" aria-hidden="true">${SCOUT_DRONE_ICON}</span><span class="sdp-word">Explore</span><span class="sdp-time"></span></button>`;
    (el.querySelector("button") as HTMLButtonElement).onclick = (event) => {
      event.stopPropagation();
      const live = current;
      if (!live) return;
      const now = (live.deps.now ?? Date.now)();
      const air = live.state.scoutDroneFlight;
      if (air && now < air.landsAt) {
        const at = scoutDronePositionAt(air, now, WORLD_WIDTH, WORLD_HEIGHT);
        // Frames the drone without selecting the fog tile under it, whose sheet would cover the drone.
        if (at) live.deps.focus(Math.round(at.x), Math.round(at.y), { select: false });
        return;
      }
      live.state.scoutDronePicking = { ...live.state.scoutDronePicking, active: true, stops: [] };
      live.deps.rerender();
    };
  }
  const button = el.querySelector("button") as HTMLButtonElement;
  // A town just gave back a charge: "+1" flashes on the pill (client-scout-drone-refill-notice.ts).
  syncScoutRefillPulse(button, state.scoutRefillNotice, nowMs);
  const empty = refill !== undefined;
  button.classList.toggle("is-ready", ready);
  button.classList.toggle("is-empty", empty);
  // Nothing to send while every charge is out: the pill only tells the wait.
  button.disabled = empty;
  el.classList.toggle("is-offer", ready || empty);
  // "Explore 3/8": how many charges are ready of how many (owner, First-15 round 1).
  const count = scoutChargeCount(state, nowMs);
  const label = ready
    ? `Explore: send the scout drone, ${count} charges ready`
    : empty
      ? `Explore: no charges ready, next in ${refill}`
      : `Find the scout drone, back in ${scoutClock(flight!.landsAt - nowMs)}`;
  button.setAttribute("aria-label", label);
  el.style.display = "flex";
  const time = el.querySelector(".sdp-time")!;
  const text = ready ? count : empty ? `next in ${refill}` : scoutClock(flight!.landsAt - nowMs);
  if (time.textContent !== text) time.textContent = text;
  return ready || empty ? "offer" : "flight";
};

const renderCard = (state: ClientState, deps: ScoutHudDeps, nowMs: number): boolean => {
  const report = state.scoutDroneReport;
  if (!report || !scoutReportCardVisible(state, nowMs)) {
    const shown = document.getElementById(CARD_ID);
    if (report && shown && shown.style.display !== "none" && nowMs - report.at >= SCOUT_REPORT_CARD_MS) guardClosedCard(shown, Date.now());
    hide(CARD_ID);
    return false;
  }
  const el = ensure(CARD_ID);
  const key = String(report.at);
  if (el.dataset.reportAt !== key) {
    el.dataset.reportAt = key;
    // Where a chip's finds are, never the player's own land (client-scout-drone-find-places.ts).
    const mainKind = scoutReportChips(report).find((chip) => chip.find)?.find;
    const placesFor = (live: ClientState, kind: ScoutFind["kind"], resource?: string): Array<{ x: number; y: number }> =>
      scoutReportChipPlaces(live, report, mainKind, kind, resource);
    el.innerHTML = reportCardHtml(report, (id) => state.playerNames.get(id) ?? "another empire", (chip) => Boolean(chip.find && placesFor(state, chip.find.kind, chip.find.resource).length > 0));
    // Each framable chip steps the camera through its finds, one per tap, keeping the card open.
    el.querySelectorAll<HTMLButtonElement>(".srs-chip.is-framable").forEach((chip) => {
      chip.onclick = (event: MouseEvent) => {
        event.stopPropagation();
        const live = current;
        if (!live) return;
        const places = placesFor(live.state, chip.dataset.findKind as ScoutFind["kind"], chip.dataset.findResource);
        if (places.length === 0) return;
        const next = Number(chip.dataset.step ?? "0") % places.length;
        chip.dataset.step = String(next + 1);
        live.deps.focus(places[next]!.x, places[next]!.y, { select: false });
        // A gold ring stays on the find until the next tap or the card closes: the camera moved but players
        // could not tell which tile was the dock (review round 8).
        live.state.scoutFindFocus = { x: places[next]!.x, y: places[next]!.y };
      };
    });
    const close = (): void => {
      guardClosedCard(el, Date.now());
      if (current?.state.scoutDroneReport?.at === report.at) current.state.scoutDroneReport = undefined;
      if (current) current.state.scoutFindFocus = undefined;
      current?.deps.rerender();
    };
    (el.querySelector(".srs-close") as HTMLButtonElement).onclick = (event) => {
      event.stopPropagation();
      close();
    };
    countUp(el.querySelector<HTMLElement>(".srs-chip.is-explored b"), report.explored ?? 0);
  }
  if (el.style.display !== "flex") settleFreshPopup(el);
  el.style.display = "flex";
  return true;
};

let visibilityHooked = false;
/** Coming back to the tab redraws, so a report that landed while it was hidden shows at once. */
const hookVisibility = (): void => {
  if (visibilityHooked || typeof document === "undefined") return;
  visibilityHooked = true;
  document.addEventListener("visibilitychange", () => {
    if (current && document.visibilityState !== "hidden") renderScoutDroneHud(current.state, current.deps);
  });
};

export { hudPanelOpen };

/** Draws the dock, the flight pill or the report card. Call on every HUD render. */
export const renderScoutDroneHud = (state: ClientState, deps: ScoutHudDeps): void => {
  current = { state, deps };
  const nowMs = (deps.now ?? Date.now)();
  renderScoutDroneDock(state, deps);
  // Only over the map itself: a flight replayed on reconnect drew the pill over the loading screen. Nor over a
  // full-screen card (Town captured, Waystation activated, occupation survey): the pill sits above them and
  // covered the Town captured card's Garrison button (player report 2026-11-22).
  // Nor over an open screen (Manifest, Diplomacy, Ranks...), side panel or sheet: the pill and card live on <body>
  // and #hud is its own stacking context, so any z-index put them over every panel. The Explore pill sat on the
  // victory bars, the tech text and the diplomacy card (Playtest Run 5). They wait, like under a card.
  const cardOver = activeFullscreenCard() !== undefined || hudPanelOpen(state);
  const mapUp = isMapUnobstructed(state) && !cardOver;
  hookVisibility();
  // On a phone the report waits for an open tile sheet: it lay over the sheet's title and its ✕, so closing the report
  // closed the sheet instead (fast playtest run 16, pt-techtree). Its time stands still meanwhile, as under a card.
  const sheetOver = document.body.classList.contains("hud-v2-compact") && document.querySelector("#hud-v2-tile:not([hidden])") !== null;
  // A report already on screen when a card covers it gets back the time it spent hidden, so it is still there
  // when the card closes (review of PR #2931: a slow Garrison choice let it expire unseen, already acked).
  // One the player has had time to read goes when they open a screen themselves: it came back after every one of
  // them (fast playtest run 12, five of six players), and after every tile, over the town it had just pointed to
  // (six-player playtest 2027-01-01, pt-explorer).
  if ((cardOver || sheetOver) && !screenWasOver && activeFullscreenCard() === undefined && state.scoutDroneReport && state.scoutDroneReport.viewed !== false && (coveredSince ?? nowMs) - state.scoutDroneReport.at >= SCOUT_REPORT_READ_MS) {
    state.scoutDroneReport = undefined;
    state.scoutFindFocus = undefined;
  }
  screenWasOver = cardOver || sheetOver;
  const shown = state.scoutDroneReport;
  if (cardOver || sheetOver) coveredSince ??= nowMs;
  else if (coveredSince !== undefined) {
    if (shown && shown.viewed !== false && shown.at <= coveredSince && coveredSince - shown.at < SCOUT_REPORT_CARD_MS) shown.at += nowMs - coveredSince;
    coveredSince = undefined;
  }
  // A report that arrived while the page was hidden or loading (a backgrounded tab, a locked phone, a login)
  // starts its 90 s when the player can first see it, and only then counts as seen, for every device: the
  // server keeps it on the player until told (player report 2026-11-21).
  const report = state.scoutDroneReport;
  // Only when its card can actually show: not while planning or with the next drone up (scoutReportCardVisible).
  const cardCanShow = !state.scoutDronePicking.active && !(state.scoutDroneFlight && nowMs < state.scoutDroneFlight.landsAt);
  // Nor while the player taps or a confirm sheet is open: it took the taps meant for them (playtest 2026-12-30).
  const reportHeld = report?.viewed === false && noticesHeld(document, Date.now());
  if (!reportHeld && report?.viewed === false && mapUp && !sheetOver && cardCanShow && document.visibilityState !== "hidden") {
    report.viewed = true;
    report.at = nowMs;
    if (report.id) {
      noteScoutReportShownHere(report.id);
      state.scoutReportUnacked = report.id;
    }
  }
  // Only on a live session: the send path reports an auth error otherwise, and this retries on every render.
  if (state.scoutReportUnacked && state.connection === "initialized" && deps.send({ type: "SCOUT_REPORT_SEEN", id: state.scoutReportUnacked })) state.scoutReportUnacked = undefined;
  syncScoutCampLeadRelease(state, deps.send);
  const card = mapUp && !sheetOver && !reportHeld ? renderCard(state, deps, nowMs) : (hide(CARD_ID), false);
  renderScoutRefillNotice(state, nowMs, mapUp);
  const pillMode = mapUp ? renderPill(state, deps, nowMs, card) : (hide(PILL_ID), undefined);
  const pill = pillMode !== undefined;
  const offering = pillMode === "offer";
  // Planning, the flight and the report hide the House nudge (client-scout-drone-hud.css). They no longer fold
  // the guide card: it vanished on Go and on every drone report (first-15 r4, pt-newcomer, pt-grandparent);
  // the card sidesteps the pill and report instead (tutorial-guide-placement.ts). The offer leaves them be.
  // Under a full-screen card the phase stands as it was.
  if (!cardOver) {
    const focusPhase = state.scoutDronePicking.active ? "plan" : pill && !offering ? "flight" : card ? "report" : "";
    document.body.classList.toggle("scout-focus", focusPhase !== "");
    document.body.classList.toggle("scout-report-up", card); // the small bubbles wait (client-map-box.css)
    // On a phone the flight pill sits beside the search lens, which stays up only in flight (client-scout-drone-dock.css).
    document.body.classList.toggle("scout-flying", pill && !offering);
  }
  // The pill's clock moves every second, and the card times out; the dock keeps its own ticker. Under a
  // full-screen card it keeps ticking only for a drone in the air or a report still to show, so either comes
  // back once the card closes; a report that timed out before the card opened does not keep it going.
  const reportWaiting = Boolean(shown && (shown.viewed === false || (coveredSince !== undefined && coveredSince - shown.at < SCOUT_REPORT_CARD_MS)));
  const waiting = (cardOver || sheetOver) && (Boolean(state.scoutDroneFlight && nowMs < state.scoutDroneFlight.landsAt) || reportWaiting);
  // Closing a tile's sheet draws no HUD of its own, so the pill came back only when something else did, seconds
  // later (fast playtest run 4, pt-explorer): keep looking while a sheet or screen is all that hides it.
  const covered = state.authSessionReady && (state.tileActionMenu.visible || hudPanelOpen(state));
  const keepLooking = Boolean(pill || card || waiting || covered || reportHeld);
  if (keepLooking && !ticker) {
    ticker = setInterval(() => {
      if (current) renderScoutDroneHud(current.state, current.deps);
    }, 1000);
  } else if (!keepLooking && ticker) {
    clearInterval(ticker);
    ticker = undefined;
  }
};
