// What the player said yes to when Expand To asked "Attack on the way?". It used to be one yes for the whole route,
// and the route is re-planned every step: a quote of 1 attack ran to 12 against a House that had taken the target
// since it was last seen (fix check 2026-12-24, pt-explorer). A yes now covers the quoted number of attacks on the
// quoted owners; anything more parks the waypoint until the player approves again.
import { wireStepsForPlan, type WaypointPlan, type WaypointStep, type WaypointWireStep } from "@border-empires/shared";
import { playerDisplayNameForOwnerFromState } from "../client-owner-name/client-owner-name.js";
import type { ClientState } from "../client-state/client-state.js";

export type WaypointAttackApproval = {
  /** Attacks still covered. */
  remaining: number;
  /** Whose land they may hit. Absent for a route resumed from the server, which keeps the steps but not their owners. */
  ownerIds?: string[];
};

type TileState = Pick<ClientState, "tiles">;
type NameState = Parameters<typeof playerDisplayNameForOwnerFromState>[0];

/** The approval a confirmed plan gives; undefined when it has no attacks. */
export const approvalForPlan = (plan: WaypointPlan, state: TileState, keyFor: (x: number, y: number) => string): WaypointAttackApproval | undefined => {
  if (plan.attackCount <= 0) return undefined;
  const ownerIds = new Set<string>();
  for (const step of plan.steps) {
    const ownerId = step.action === "ATTACK" ? state.tiles.get(keyFor(step.target.x, step.target.y))?.ownerId : undefined;
    if (ownerId) ownerIds.add(ownerId);
  }
  return { remaining: plan.attackCount, ownerIds: [...ownerIds] };
};

const isBarbarian = (ownerId: string | undefined): boolean => ownerId?.startsWith("barbarian-") === true;

/** Whether the next leg may go: a claim always, an attack only within the approval. A barbarian chase may hit barbarians freely. */
export const waypointStepApproved = (
  waypoint: { attackApproval?: WaypointAttackApproval; trackBarbarian?: boolean },
  step: Pick<WaypointStep, "action">,
  targetOwnerId: string | undefined
): boolean => {
  if (step.action !== "ATTACK") return true;
  if (waypoint.trackBarbarian && isBarbarian(targetOwnerId)) return true;
  const approval = waypoint.attackApproval;
  if (!approval || approval.remaining <= 0) return false;
  return !approval.ownerIds || (targetOwnerId !== undefined && approval.ownerIds.includes(targetOwnerId));
};

/** `sentAttackKey`: the tile of the last approved attack the server accepted. */
type ApprovedWaypoint = { attackApproval?: WaypointAttackApproval; sentAttackKey?: string; trackBarbarian?: boolean };

/** The server accepted an approved attack; true when it used up some of the approval. A barbarian chase's fights with barbarians are free. */
export const spendWaypointAttack = (waypoint: ApprovedWaypoint, targetOwnerId: string | undefined): boolean => {
  if (waypoint.trackBarbarian && isBarbarian(targetOwnerId)) return false;
  if (!waypoint.attackApproval || waypoint.attackApproval.remaining <= 0) return false;
  waypoint.attackApproval = { ...waypoint.attackApproval, remaining: waypoint.attackApproval.remaining - 1 };
  return true;
};

/** Whether a route re-planned after the prompt still asks for no more than the prompt showed. */
export const approvalCovers = (shown: WaypointAttackApproval | undefined, needed: WaypointAttackApproval | undefined): boolean =>
  !needed || (shown !== undefined && needed.remaining <= shown.remaining && (needed.ownerIds ?? []).every((id) => !shown.ownerIds || shown.ownerIds.includes(id)));

/**
 * The steps the server may replay while the player is away: up to the first attack the approval doesn't cover, each with whose land it is.
 * The attack already sent, or won, is left out: once that land is ours, the next step's launch tile is ours and the server goes on from there.
 */
export const approvedWireSteps = (
  waypoint: ApprovedWaypoint & { plan: Pick<WaypointPlan, "steps" | "reachable">; pausedForPrice?: boolean },
  state: Pick<ClientState, "tiles" | "me">
): WaypointWireStep[] => {
  // A route the player has not agreed to pay for is not walked while they are away either.
  if (!waypoint.plan.reachable || waypoint.pausedForPrice) return [];
  const budget: ApprovedWaypoint = { ...waypoint };
  const steps: WaypointWireStep[] = [];
  for (const [index, wire] of wireStepsForPlan(waypoint.plan.steps).entries()) {
    const step = waypoint.plan.steps[index]!;
    const key = `${step.target.x},${step.target.y}`;
    const ownerId = state.tiles.get(key)?.ownerId;
    // A won one names no House, so left in, the server would attack whoever took the land since.
    if (step.action === "ATTACK" && (key === waypoint.sentAttackKey || ownerId === state.me)) continue;
    if (!waypointStepApproved(budget, step, ownerId)) break;
    if (step.action === "ATTACK") spendWaypointAttack(budget, ownerId);
    steps.push(step.action === "ATTACK" && ownerId ? { ...wire, ownerId } : wire);
  }
  return steps;
};

/** The approval left in the server's copy: its attacks from the cursor on, minus those already won. */
export const approvalFromServerSteps = (
  entry: { steps?: WaypointWireStep[]; cursor?: number },
  state: Pick<ClientState, "tiles" | "me">
): WaypointAttackApproval | undefined => {
  const attacks = (entry.steps ?? []).slice(Math.max(0, entry.cursor ?? 0)).filter((step) => step.action === "ATTACK" && state.tiles.get(`${step.target.x},${step.target.y}`)?.ownerId !== state.me);
  if (attacks.length === 0) return undefined;
  const ownerIds = attacks.flatMap((step) => (step.ownerId ? [step.ownerId] : []));
  return { remaining: attacks.length, ...(ownerIds.length === attacks.length ? { ownerIds: [...new Set(ownerIds)] } : {}) };
};

/** This tab's approval, less the attacks the server fought while the tab was away. */
export const approvalAfterServerReplay = (
  mine: WaypointAttackApproval | undefined,
  entry: { steps?: WaypointWireStep[]; cursor?: number },
  state: Pick<ClientState, "tiles" | "me">
): WaypointAttackApproval | undefined => {
  const left = approvalFromServerSteps(entry, state);
  if (!mine) return left;
  // Without steps the server has nothing it could have fought.
  return entry.steps?.length ? { ...mine, remaining: Math.min(mine.remaining, left?.remaining ?? 0) } : mine;
};

/** `previous`: the stamp this replaces. The server keeps the newer one, and the last may come from a device with a faster clock. */
export const newPlanStamp = (playerId: string, previous = 0): { planId: string; plannedAt: number } => {
  const plannedAt = Math.max(Date.now(), previous + 1);
  return { planId: `plan-${playerId}-${plannedAt}-${Math.random().toString(36).slice(2, 8)}`, plannedAt };
};

/** Reads a saved approval back; undefined for anything else, so the route asks again. */
export const parseWaypointAttackApproval = (value: unknown): WaypointAttackApproval | undefined => {
  if (typeof value !== "object" || value === null) return undefined;
  const { remaining, ownerIds } = value as { remaining?: unknown; ownerIds?: unknown };
  if (typeof remaining !== "number" || !Number.isInteger(remaining) || remaining < 0) return undefined;
  if (ownerIds === undefined) return { remaining };
  if (!Array.isArray(ownerIds) || !ownerIds.every((id): id is string => typeof id === "string")) return undefined;
  return { remaining, ownerIds };
};

/** Who the parked attack would hit: "Insurgents" or the House's name. */
export const attackedOwnerName = (state: NameState, ownerId: string | undefined): string =>
  isBarbarian(ownerId) ? "Insurgents" : playerDisplayNameForOwnerFromState(state, ownerId) ?? "another empire";
