import type { DomainPlayer, DomainTileState } from "@border-empires/game-domain";
import type { CommandEnvelope, SimulationEvent } from "@border-empires/sim-protocol";
import {
  SCOUT_DRONE_MESSAGE_TYPE,
  SCOUT_DRONE_VISION_RADIUS,
  SCOUT_FINDS_MESSAGE_TYPE,
  SCOUT_REPORT_ACTIVITY_MIN_INTERVAL_MS,
  planScoutDroneRoute,
  planScoutDroneWaypointFlight,
  scoutDroneRouteDeadEnd,
  scoutLeadRouteStops,
  SCOUT_DRONE_MAX_STOPS,
  extendScoutDroneFlight,
  scoutDroneStepIndexAt,
  speedUpScoutDroneFlight,
  turnScoutDroneFlightHome,
  type ScoutDroneFlight,
  type ScoutDronePayload,
  type ScoutReportFindings,
  type ScoutFind,
  type ScoutFindsPayload
} from "@border-empires/shared";
import type { PersonalImpactEvent } from "../personal-impact-log/personal-impact-log.js";
import type { VisibilityCoverageTracker, VisibilityTransitionCallbacks } from "../visibility-coverage-cache.js";
import { campHasKnownLandRoute } from "./scout-drone-camp-land-route.js";
import { holdScoutReport, markScoutReportSeen, unseenScoutReport } from "./scout-drone-held-report.js";
import { createScoutChargeLedger } from "./scout-drone-charge-ledger.js";
import { createScoutTownRefill, type ScoutTownRefill } from "./scout-drone-town-refill.js";
import { createScoutDockedRefundGate } from "./scout-drone-docked-refund.js";
import { parseScoutDroneExploreStops } from "./scout-drone-explore-payload.js";
import { createScoutFindings, scoutFindingsReport, type ScoutExploredLookup, type ScoutFindings } from "./scout-drone-findings.js";
import { createScoutDroneBorders, type ScoutBorderFlight, type ScoutDroneBorderGauge, type ScoutSighting } from "./scout-drone-borders.js";
import { createScoutDroneWorlds } from "./scout-drone-worlds.js";
import { createScoutCampLeadFlights, type ScoutCampLeadFlightsGauge } from "./scout-drone-camp-lead.js";
import { SCOUT_SIGHTED_MAX_COOLDOWN_ENTRIES, createScoutRivalAlerts, type ScoutRivalAlertsGauge } from "./scout-drone-rival-alerts.js";

export { isPlanetaryDefenseId } from "./scout-drone-worlds.js";

// Explore (docs/explore-scout-plan.md §13): one scout drone per player, launched
// from the active AFC nearest its first stop. It flies through its stops (each
// leg at most SCOUT_DRONE_MAX_LEG_TILES open tiles, shared scout-drone-route.ts),
// then straight home; a recall or a rival border ahead also sends it straight
// home from where it is (back along its route only when a rival border lies
// across the line home). EXPLORE while it is out adds the stops to its route
// (extendScoutDroneFlight), up to SCOUT_DRONE_MAX_ROUTE_STOPS in all. Each stop
// it will reach spends one charge; a charge refills SCOUT_DRONE_CHARGE_REFILL_MS
// later. Spends are kept on the player record and saved with snapshots
// (scout-drone-charge-ledger.ts), and every SCOUT_DRONE message carries them.
// While it flies it holds a radius-3 temporary reveal on the tile it is over,
// through the same coverage the fog of war and Planetary Defense wake-up read,
// so both follow it with no extra rules; the report counts what it saw out and
// home. Flights live only in memory: they last minutes, and a restart docks any
// drone in the air (EXPLORE is excluded from restart parity for this reason,
// sim-protocol command-coverage-sets.ts).

/** Hard bounds (docs/agents/state-and-persistence-discipline.md); each eviction or refusal counts in gauge(). */
export const SCOUT_DRONE_MAX_ACTIVE_FLIGHTS = 10_000;
export { SCOUT_SIGHTED_MAX_COOLDOWN_ENTRIES };

/** A flight in the air. `flight` is replaced when a border turns it back or sends it round (scout-drone-borders.ts); `lastStepIndex` is the last step applied to vision and findings (-1 before launch); `revealAt` the tile holding its reveal. */
type ActiveFlight = ScoutBorderFlight & {
  readonly findings: ScoutFindings;
  /** Rivals already told about this flight: each is alerted once, when the drone first crosses its land. */
  readonly alertedRivals: Set<string>;
  /** The guide's free flight: its camp, until the drone is over it (scout-drone-camp-lead.ts). */
  campLead?: { x: number; y: number } | undefined;
};

export type ScoutDroneRuntimeDeps = {
  readonly now: () => number;
  readonly worldWidth: number;
  readonly worldHeight: number;
  readonly tiles: () => ReadonlyMap<string, DomainTileState>;
  readonly players: () => ReadonlyMap<string, DomainPlayer>;
  readonly afcTileKeys: (playerId: string) => Iterable<string>;
  /** Owner of the authoritative reach border at a tile, if any: own and allied reach count as home ground. */
  readonly reachOwnerAt: (x: number, y: number) => string | undefined;
  /** Whether the player can see the tile now: routes are planned on what they can see (scout-drone-worlds.ts). */
  readonly isVisible: (playerId: string, x: number, y: number) => boolean;
  // Getters: the runtime builds its coverage tracker after this module is created.
  readonly visibilityCoverage: () => Pick<VisibilityCoverageTracker, "addTemporaryReveal" | "removeTemporaryReveal" | "addTemporaryRevealCells" | "removeTemporaryRevealCells">;
  readonly visionTransitionCallbacks: () => VisibilityTransitionCallbacks;
  readonly emitEvent: (event: SimulationEvent) => void;
  readonly emitPlayerMessage: (command: Pick<CommandEnvelope, "commandId" | "playerId">, payload: Record<string, unknown>) => void;
  readonly recordPersonalImpact: (event: PersonalImpactEvent) => void;
  /** Whether the player has a live socket: SCOUT_FINDS is transient UI, sent only to someone watching. */
  readonly isPlayerSubscribed?: (playerId: string) => boolean;
  /** Explored-tile memory: the report counts the tiles the flight explored first, as Cartographer does. */
  readonly isExplored?: ScoutExploredLookup;
  /** PLAYER_UPDATE at landing, so the Cartographer counter shows the flight's tiles with its report. */
  readonly emitPlayerStateUpdate?: (command: Pick<CommandEnvelope, "commandId" | "playerId">) => void;
  /** Live Insurgent camp tile keys: the guided flight to the nearest one the player has never seen is free and shows it (scout-drone-camp-lead.ts). Needs isExplored. */
  readonly liveCampKeys?: () => Iterable<string>;
  /** The House is landing (pending respawn notice): towns in sight at spawn give no charge (scout-drone-town-refill.ts). */
  readonly isLanding?: (playerId: string) => boolean;
};

export type ScoutDroneGauge = ScoutDroneBorderGauge & ScoutCampLeadFlightsGauge & ScoutRivalAlertsGauge & {
  activeFlights: number;
  capRefusals: number;
  cooldownEvictions: number;
  /** EXPLOREs refused with SCOUT_NO_CHARGES. */
  noChargeRefusals: number;
  /** EXPLOREs that would take a flying drone past SCOUT_DRONE_MAX_ROUTE_STOPS (SCOUT_ROUTE_FULL). */
  routeFullRefusals: number;
  /** Finds sent mid-flight in SCOUT_FINDS (the client's pops). */
  findsSent: number;
  /** Resends that carried the player's unseen landing report (scout-drone-held-report.ts). */
  heldReportsResent: number;
  /** SCOUT_REPORT_SEEN that cleared a report. */
  heldReportsSeen: number;
  /** Unseen reports dropped after a day. */
  heldReportsExpired: number;
  /** Players whose drone a restart docked mid-flight and whose charges boot gave back. */
  dockedFlightRefunds: number;
};

/** Stops one flight may hold once extended mid-flight (EXPLORE while the drone is out). */
export const SCOUT_DRONE_MAX_ROUTE_STOPS = SCOUT_DRONE_MAX_STOPS * 2;

export type ScoutDroneRuntime = {
  readonly handleExplore: (command: CommandEnvelope) => void;
  /** RECALL_SCOUT: turn the drone back over the outbound tile it is over now. */
  readonly handleRecall: (command: CommandEnvelope) => void;
  /** SCOUT_REPORT_SEEN: the player saw their last report on some device, so it stops riding along (scout-drone-held-report.ts). */
  readonly handleReportSeen: (command: CommandEnvelope) => void;
  /** SCOUT_CAMP_LEAD_DONE: the player moved past the guide's First battle chapter; their camp look ends. */
  readonly handleCampLeadDone: (command: CommandEnvelope) => void;
  readonly tick: (nowMs: number) => void;
  /** Push the player their drone (live subscribe / reconnect), `flight: null` while docked, with their charges. */
  readonly sendTo: (playerId: string) => void;
  readonly flightFor: (playerId: string) => ScoutDroneFlight | undefined;
  /** The guide's camp lead for PLAYER_UPDATE guideCampLead: the camp a free guided flight may go to (scout-drone-camp-lead.ts). */
  readonly campLeadFor: (playerId: string) => { x: number; y: number } | undefined;
  readonly gauge: () => ScoutDroneGauge;
  /** A tile entered the player's coverage (`firstSighting`: never explored before): a new town gives back a charge. */
  readonly onTileSighted: ScoutTownRefill["onTileSighted"];
};

/** The runtime's EXPLORE, RECALL_SCOUT, SCOUT_REPORT_SEEN and SCOUT_CAMP_LEAD_DONE dispatch entries (runtime-command-dispatch.ts). A getter: the runtime's drones are a class field. */
export const scoutDroneCommandDispatchHandlers = (
  drones: () => Pick<ScoutDroneRuntime, "handleExplore" | "handleRecall" | "handleReportSeen" | "handleCampLeadDone">
): {
  handleExploreCommand: (command: CommandEnvelope) => void;
  handleRecallScoutCommand: (command: CommandEnvelope) => void;
  handleScoutReportSeenCommand: (command: CommandEnvelope) => void;
  handleScoutCampLeadDoneCommand: (command: CommandEnvelope) => void;
} => ({
  handleExploreCommand: (command) => drones().handleExplore(command),
  handleRecallScoutCommand: (command) => drones().handleRecall(command),
  handleScoutReportSeenCommand: (command) => drones().handleReportSeen(command),
  handleScoutCampLeadDoneCommand: (command) => drones().handleCampLeadDone(command)
});

const wrap = (v: number, size: number): number => ((v % size) + size) % size;
const keyOf = (x: number, y: number): string => `${x},${y}`;

export const createScoutDroneRuntime = (deps: ScoutDroneRuntimeDeps): ScoutDroneRuntime => {
  const flights = new Map<string, ActiveFlight>();
  // When each player's last scout report went into the shared Activity log, so free
  // back-to-back flights can't crowd out everyone's other cards. Same bound as the alert cooldowns.
  const lastReportActivityAt = new Map<string, number>();
  const charges = createScoutChargeLedger(deps.players);
  const townRefill = createScoutTownRefill({ ...deps, charges });
  let capRefusals = 0;
  let noChargeRefusals = 0;
  let routeFullRefusals = 0;
  let findsSent = 0;
  let cooldownEvictions = 0;
  // The last landing report stays on the player until they have seen it on some device (scout-drone-held-report.ts).
  let heldReportsResent = 0;
  let heldReportsSeen = 0;
  let heldReportsExpired = 0;

  const reject = (command: CommandEnvelope, code: string, message: string): void =>
    deps.emitEvent({ eventType: "COMMAND_REJECTED", commandId: command.commandId, playerId: command.playerId, code, message });

  const isOwnOrAllied = (actorId: string, ownerId: string): boolean => ownerId === actorId || (deps.players().get(actorId)?.allies.has(ownerId) ?? false);

  // Planned on what the player knows, flown on the live map (scout-drone-worlds.ts).
  const worlds = createScoutDroneWorlds({ ...deps, isOwnOrAllied });

  /** Ground ahead that became the player's reach or land mid-flight: the drone jumps forward over it. */
  const speedUpOverHomeGround = (active: ActiveFlight, nowMs: number): void => {
    const world = worlds.truth(active.playerId);
    const faster = speedUpScoutDroneFlight(active.flight, nowMs, (x, y) => world.classify(x, y).kind === "HOME");
    if (!faster) return;
    active.flight = faster;
    send(active.playerId, `scout-drone-sped-up:${active.commandId}`, { type: SCOUT_DRONE_MESSAGE_TYPE, flight: faster });
  };

  const nearestAfc = (playerId: string, target: { x: number; y: number }): { x: number; y: number } | undefined => {
    let best: { x: number; y: number; d: number } | undefined;
    for (const key of deps.afcTileKeys(playerId)) {
      const tile = deps.tiles().get(key);
      if (!tile || tile.afc?.status !== "active") continue;
      const dx = Math.abs(wrap(target.x - tile.x + deps.worldWidth / 2, deps.worldWidth) - deps.worldWidth / 2);
      const dy = Math.abs(wrap(target.y - tile.y + deps.worldHeight / 2, deps.worldHeight) - deps.worldHeight / 2);
      const d = Math.max(dx, dy);
      if (!best || d < best.d) best = { x: tile.x, y: tile.y, d };
    }
    return best;
  };

  /** Every SCOUT_DRONE message carries the player's charges, so the client's count never goes stale. */
  const send = (playerId: string, commandId: string, payload: Omit<ScoutDronePayload, "charges">): void => {
    const withCharges: ScoutDronePayload = { ...payload, charges: charges.wire(playerId, deps.now()) };
    deps.emitPlayerMessage({ commandId, playerId }, withCharges);
  };

  /** The flight whose reveal is being added: only what that shows for the first time is its find, not other new vision. */
  let revealing: ActiveFlight | undefined;
  const moveReveal = (active: ActiveFlight, to: { x: number; y: number } | undefined): void => {
    if (active.revealAt) {
      deps.visibilityCoverage().removeTemporaryReveal(active.playerId, active.revealAt.x, active.revealAt.y, SCOUT_DRONE_VISION_RADIUS, deps.visionTransitionCallbacks());
    }
    active.revealAt = to;
    if (to) {
      revealing = active;
      deps.visibilityCoverage().addTemporaryReveal(active.playerId, to.x, to.y, SCOUT_DRONE_VISION_RADIUS, deps.visionTransitionCallbacks());
      revealing = undefined;
    }
    // The fanout only drains vision edges on a TILE_DELTA_BATCH. Without one
    // here the revealed tiles waited for an unrelated batch, and the next
    // move's leave edges cancelled the unsent enter edges, so land under the
    // drone flickered in late or never and was gone again moments later
    // (playtest). An empty batch flushes them, like alliance sync does. One id
    // per flight: the gateway dedupes and looks up commands by id.
    deps.emitEvent({ eventType: "TILE_DELTA_BATCH", commandId: `scout-drone-vision:${active.commandId}`, playerId: active.playerId, tileDeltas: [] });
  };

  const rivalAlerts = createScoutRivalAlerts({ ...deps, onEviction: () => { cooldownEvictions += 1; } });
  /** A rival crossed (`sighting`), or the one a border turn-back names (scout-drone-borders.ts, no longer reached since 2026-12-05). */
  const alertRival = (active: ActiveFlight, nowMs: number, sighting?: ScoutSighting): void => {
    const { blockedByPlayerId: rivalId, blockedAtX: x, blockedAtY: y } = active.flight;
    const rival = sighting ?? (rivalId && x !== undefined && y !== undefined ? { rivalId, x, y } : undefined);
    if (rival) rivalAlerts.alert(active, rival, nowMs);
  };

  const dockedRefund = createScoutDockedRefundGate({ refundDockedFlights: charges.refundDockedFlights, flying: (id) => flights.has(id), now: deps.now, sendTo: (id) => sendTo(id) });
  const sendTo = (playerId: string): void => {
    dockedRefund.ensure();
    // A docked drone is sent as `flight: null` too: flights live only in memory, so after a
    // restart the client (and the gateway's replay of the last message) would otherwise keep a
    // flight that no longer exists and block Explore until its old landing time, which on a
    // long flight is over an hour.
    const flight = flights.get(playerId)?.flight ?? null;
    const unseen = unseenScoutReport(deps.players().get(playerId), deps.now(), () => { heldReportsExpired += 1; });
    const report = flight ? undefined : unseen;
    if (report) heldReportsResent += 1;
    send(playerId, `scout-drone:${playerId}`, { type: SCOUT_DRONE_MESSAGE_TYPE, flight, ...(report ? { report } : {}) });
  };

  const land = (active: ActiveFlight, nowMs: number): void => {
    moveReveal(active, undefined);
    if (active.campLead) campLeads.landedShort();
    flights.delete(active.playerId);
    charges.flightLanded(active.playerId);
    const report = scoutFindingsReport(active.findings);
    const { targetX, targetY, blockedByPlayerId } = active.flight;
    const foundSomething = report.towns + report.docks + report.waystations + report.watchtowers + report.resourceTiles + report.planetaryDefenseTiles + report.empiresSighted.length > 0;
    const lastLogged = lastReportActivityAt.get(active.playerId);
    if ((foundSomething || blockedByPlayerId) && (lastLogged === undefined || nowMs - lastLogged >= SCOUT_REPORT_ACTIVITY_MIN_INTERVAL_MS)) {
      if (!lastReportActivityAt.has(active.playerId) && lastReportActivityAt.size >= SCOUT_SIGHTED_MAX_COOLDOWN_ENTRIES) {
        const oldest = lastReportActivityAt.keys().next().value;
        if (oldest !== undefined) lastReportActivityAt.delete(oldest);
        cooldownEvictions += 1;
      }
      lastReportActivityAt.delete(active.playerId);
      lastReportActivityAt.set(active.playerId, nowMs);
      recordReport(active, nowMs, report);
    }
    const landed = { ...report, targetX, targetY, ...(blockedByPlayerId ? { blockedByPlayerId } : {}), id: active.commandId, landedAt: nowMs };
    holdScoutReport(deps.players().get(active.playerId), landed);
    send(active.playerId, `scout-drone-landed:${active.commandId}`, { type: SCOUT_DRONE_MESSAGE_TYPE, flight: null, report: landed });
    if (deps.isPlayerSubscribed?.(active.playerId) !== false) deps.emitPlayerStateUpdate?.({ commandId: `scout-drone-landed:${active.commandId}`, playerId: active.playerId });
  };

  const recordReport = (active: ActiveFlight, nowMs: number, report: ScoutReportFindings): void => {
    const { targetX, targetY, blockedByPlayerId } = active.flight;
    const { focusX, focusY, ...counts } = report;
    deps.recordPersonalImpact({
      kind: "SCOUT_REPORT",
      id: `scout-report:${active.commandId}`,
      playerId: active.playerId,
      occurredAt: nowMs,
      ...counts,
      // The activity card's Show jumps to x/y: the notable find, not where the drone was aimed.
      x: focusX ?? targetX,
      y: focusY ?? targetY,
      ...(blockedByPlayerId ? { blockedByPlayerId } : {})
    });
  };

  // The guide's free flight to its camp lead, and the look at the camp it leaves (scout-drone-camp-lead.ts).
  const campLeads = createScoutCampLeadFlights({
    ...deps,
    nearestAfc,
    campLandRoute: (playerId, camp) =>
      deps.isExplored ? campHasKnownLandRoute({ playerId, camp, tiles: deps.tiles(), isExplored: deps.isExplored, worldWidth: deps.worldWidth, worldHeight: deps.worldHeight }) : true,
    leadRouteReaches: (playerId, launch, lead) => {
      const flight = planScoutDroneWaypointFlight(launch, scoutLeadRouteStops(launch, lead, deps.worldWidth, deps.worldHeight), deps.now(), worlds.known(playerId));
      return Boolean(flight && flight.endReason !== "BLOCKED" && flight.targetX === lead.x && flight.targetY === lead.y);
    },
    flushVision: (playerId, commandId) => deps.emitEvent({ eventType: "TILE_DELTA_BATCH", commandId, playerId, tileDeltas: [] })
  });

  const borders = createScoutDroneBorders<ActiveFlight>({
    worlds,
    charges,
    moveReveal,
    alertRival,
    sendFlight: (active, prefix) => send(active.playerId, `${prefix}${active.commandId}`, { type: SCOUT_DRONE_MESSAGE_TYPE, flight: active.flight })
  });

  const advance = (active: ActiveFlight, nowMs: number): void => {
    speedUpOverHomeGround(active, nowMs);
    const { flight } = active;
    const index = scoutDroneStepIndexAt(flight, nowMs);
    if (index > active.lastStepIndex) {
      const owner = deps.players().get(active.playerId);
      // Steps passed since the last tick all count toward the report, even when a slow tick skipped them,
      // and the way home too: a straight return flies over new ground. Only outbound steps can turn it
      // back. A border on the way home sends it round, or, with no way round, it keeps flying home:
      // a border must never strand the drone.
      // What the steps passed this tick found, sent as it happens so the client can pop it over the map:
      // players waited 2-3 minutes with nothing to show until the landing report (review 2026-11-21).
      const found: ScoutFind[] = [];
      const sendFound = (): void => {
        if (found.length === 0 || deps.isPlayerSubscribed?.(active.playerId) === false) return;
        const payload: ScoutFindsPayload = { type: SCOUT_FINDS_MESSAGE_TYPE, launchedAt: flight.launchedAt, finds: found };
        // One id per flight, as for the drone's vision batches: the gateway records each player message by
        // commandId, and an id per tick would grow that store with every find.
        deps.emitPlayerMessage({ commandId: `scout-finds:${active.commandId}`, playerId: active.playerId }, payload);
        findsSent += found.length;
      };
      for (let i = Math.max(0, active.lastStepIndex + 1); i <= index; i += 1) {
        // A border turns it back on the way out, or sends it round on the way home (scout-drone-borders.ts).
        if (borders.meetIfBlocked(active, i, nowMs)) {
          sendFound();
          return;
        }
        const step = flight.steps[i]!;
        const rivalId = worlds.rivalAt(active.playerId, step.x, step.y);
        if (rivalId) alertRival(active, nowMs, { rivalId, x: step.x, y: step.y });
        // Every step passed is revealed, so a tick that covers two never reports what the map doesn't show.
        if (active.revealAt?.x !== step.x || active.revealAt.y !== step.y) moveReveal(active, { x: step.x, y: step.y });
        if (owner) found.push(...active.findings.observe(step.x, step.y, owner));
        // The guided flight shows its camp once the drone is over it on the way out, never at launch.
        if (active.campLead && i <= flight.turnIndex && campLeads.arriveIfOver(active.playerId, active.campLead, step, active.commandId)) active.campLead = undefined;
      }
      sendFound();
      active.lastStepIndex = index;
    }
    if (nowMs >= flight.landsAt) {
      land(active, nowMs);
      return;
    }
    const step = flight.steps[index];
    if (step && (active.revealAt?.x !== step.x || active.revealAt.y !== step.y)) moveReveal(active, { x: step.x, y: step.y });
  };

  /** SCOUT_NO_CHARGES, then the player's drone and charges again: a client that let Explore through had a stale count (player report 2026-11-26). */
  const refuseNoCharges = (command: CommandEnvelope): void => {
    noChargeRefusals += 1;
    reject(command, "SCOUT_NO_CHARGES", "no scout drone charges left");
    sendTo(command.playerId);
  };

  /** EXPLORE while the drone is out: the new stops join its route (shared extendScoutDroneFlight). */
  const extendFlight = (command: CommandEnvelope, active: ActiveFlight, stops: Array<{ x: number; y: number }>): void => {
    const now = deps.now();
    if (stops.length > charges.available(active.playerId, now)) return refuseNoCharges(command);
    if ((active.flight.waypoints?.length ?? 1) + stops.length > SCOUT_DRONE_MAX_ROUTE_STOPS) {
      routeFullRefusals += 1;
      return reject(command, "SCOUT_ROUTE_FULL", "your scout drone's route is full");
    }
    const extended = extendScoutDroneFlight(active.flight, now, stops, worlds.known(active.playerId, active.bordersSeen));
    if (!extended) return reject(command, "SCOUT_NO_PATH", "no clear way to those tiles");
    charges.spendFlight(active.playerId, extended.newStopsReached, now);
    active.flight = extended.flight;
    active.homeRouteKept = false;
    send(active.playerId, command.commandId, { type: SCOUT_DRONE_MESSAGE_TYPE, flight: active.flight });
    deps.emitEvent({ eventType: "COMMAND_RESOLVED", commandId: command.commandId, playerId: command.playerId });
  };

  return {
    campLeadFor: campLeads.campLeadFor,
    handleExplore: (command) => {
      dockedRefund.ensure();
      const actor = deps.players().get(command.playerId);
      const stops = parseScoutDroneExploreStops(command.payloadJson, deps.worldWidth, deps.worldHeight);
      if (!actor || !stops) return reject(command, "BAD_COMMAND", "invalid explore request");
      const flying = flights.get(actor.id);
      if (flying) {
        // Catch up first (it may have just landed); a drone still out takes the new stops on.
        advance(flying, deps.now());
        if (flights.has(actor.id)) return extendFlight(command, flying, stops);
      }
      if (flights.size >= SCOUT_DRONE_MAX_ACTIVE_FLIGHTS) {
        capRefusals += 1;
        return reject(command, "SCOUT_DRONE_BUSY", "no scout drones can launch right now");
      }
      const first = stops[0]!;
      const world = worlds.known(actor.id);
      const targetOwnerId = deps.tiles().get(keyOf(first.x, first.y))?.ownerId;
      if (targetOwnerId && isOwnOrAllied(actor.id, targetOwnerId)) return reject(command, "SCOUT_TARGET_HOME", "explore past your own land");
      // The guide's flight to its camp lead (scout-drone-camp-lead.ts): checked here, never trusted from the client.
      const guidedOrBlocked = campLeads.guidedFlight(actor.id, stops);
      // The client's lead was stale: a border now cuts this camp off. Say so, charge nothing; the guide moves on.
      if (guidedOrBlocked && "blocked" in guidedOrBlocked) return reject(command, "SCOUT_LEAD_BLOCKED", "a rival border blocks the way to this camp: no charge, the guide picks another");
      const guided = guidedOrBlocked;
      const launch = guided?.launch ?? nearestAfc(actor.id, first);
      if (!launch) return reject(command, "SCOUT_NO_AFC", "scout drones launch from an active AFC");
      // A border the player can see, right past their land: say so, and spend no charge on a flight that finds nothing.
      if (scoutDroneRouteDeadEnd(planScoutDroneRoute(launch, stops, world))) return reject(command, "SCOUT_BORDER_BLOCKED", "a rival border blocks the way");
      const now = deps.now();
      if (!guided && stops.length > charges.available(actor.id, now)) return refuseNoCharges(command);
      const flight = planScoutDroneWaypointFlight(launch, stops, now, world);
      if (!flight) return reject(command, "SCOUT_NO_PATH", "no clear way out from your AFC toward that tile");
      // The guided flight is always free: one a border cuts short is counted, never charged (first-15 round 2).
      if (guided) campLeads.confirmFree(flight, guided.lead);
      const campLead = guided?.lead;
      if (!campLead && stops.length > charges.available(actor.id, now)) return refuseNoCharges(command);
      // One charge per stop it will actually reach: a route cut short at a rival border costs less.
      if (!campLead) charges.spendFlight(actor.id, flight.waypoints?.length ?? 1, now);
      const active: ActiveFlight = { playerId: actor.id, commandId: command.commandId, flight, lastStepIndex: -1, revealAt: undefined, findings: createScoutFindings(deps.tiles, deps.worldWidth, deps.worldHeight, Boolean(deps.isExplored)), alertedRivals: new Set(), bordersSeen: new Set(), homeReroutes: 0, homeRouteKept: false, campLead };
      flights.set(actor.id, active);
      advance(active, now);
      send(actor.id, command.commandId, { type: SCOUT_DRONE_MESSAGE_TYPE, flight });
      deps.emitEvent({ eventType: "COMMAND_RESOLVED", commandId: command.commandId, playerId: command.playerId });
    },
    handleReportSeen: (command) => {
      let id: unknown;
      try {
        id = (JSON.parse(command.payloadJson) as { id?: unknown }).id;
      } catch {
        id = undefined;
      }
      // Seen on one device: resend without it, so the player's other devices and the gateway's replay copy drop it too.
      if (markScoutReportSeen(deps.players().get(command.playerId), id)) {
        heldReportsSeen += 1;
        sendTo(command.playerId);
      }
      // A repeat or a stale id is fine: another device may have said so first.
      deps.emitEvent({ eventType: "COMMAND_RESOLVED", commandId: command.commandId, playerId: command.playerId });
    },
    handleCampLeadDone: (command) => {
      campLeads.release(command.playerId, command.commandId);
      deps.emitEvent({ eventType: "COMMAND_RESOLVED", commandId: command.commandId, playerId: command.playerId });
    },
    handleRecall: (command) => {
      const active = flights.get(command.playerId);
      if (!active) return reject(command, "SCOUT_DRONE_DOCKED", "your scout drone is not out");
      const now = deps.now();
      // Catch up first: outbound tiles passed since the last tick still count toward the
      // report, and a border on the path may already have turned it back (or it landed).
      advance(active, now);
      // Already called home (it may still be finishing its last outbound leg), or past its turn.
      if (!flights.has(command.playerId) || active.flight.endReason === "RECALLED" || active.lastStepIndex >= active.flight.turnIndex) {
        return reject(command, "SCOUT_DRONE_RETURNING", "your scout drone is already flying home");
      }
      // Turn over the tile it is flying toward: it finishes this leg, then heads home
      // (turning over the last tile reached would snap it backwards mid-leg).
      active.flight = turnScoutDroneFlightHome(active.flight, active.lastStepIndex + 1, now, worlds.known(command.playerId, active.bordersSeen));
      send(command.playerId, command.commandId, { type: SCOUT_DRONE_MESSAGE_TYPE, flight: active.flight });
      deps.emitEvent({ eventType: "COMMAND_RESOLVED", commandId: command.commandId, playerId: command.playerId });
    },
    tick: (nowMs) => {
      townRefill.arm(); // booted: coverage rebuilt and explored memory restored
      dockedRefund.ensure();
      for (const active of [...flights.values()]) advance(active, nowMs);
      campLeads.tick();
      rivalAlerts.prune(nowMs);
      for (const [key, at] of lastReportActivityAt) if (nowMs - at >= SCOUT_REPORT_ACTIVITY_MIN_INTERVAL_MS) lastReportActivityAt.delete(key);
    },
    sendTo,
    onTileSighted: (playerId, tileKey, firstSighting) => {
      if (firstSighting && revealing?.playerId === playerId) revealing.findings.noteFirstSighting(tileKey);
      townRefill.onTileSighted(playerId, tileKey, firstSighting);
    },
    flightFor: (playerId) => flights.get(playerId)?.flight,
    gauge: () => ({
      activeFlights: flights.size,
      capRefusals,
      cooldownEvictions,
      routeFullRefusals,
      noChargeRefusals,
      findsSent,
      heldReportsResent,
      heldReportsSeen,
      heldReportsExpired,
      dockedFlightRefunds: dockedRefund.refundedPlayers(),
      ...borders.gauge(),
      ...campLeads.gauge(),
      ...rivalAlerts.gauge()
    })
  };
};
