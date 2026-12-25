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

type ApprovedWaypoint = { attackApproval?: WaypointAttackApproval; attackUnsettled?: boolean; trackBarbarian?: boolean };

/** One approved attack was handed to the attack queue. A barbarian chase's fights with barbarians are free. */
export const spendWaypointAttack = (waypoint: ApprovedWaypoint, step: Pick<WaypointStep, "action">, targetOwnerId: string | undefined): void => {
  if (step.action !== "ATTACK" || (waypoint.trackBarbarian && isBarbarian(targetOwnerId))) return;
  if (!waypoint.attackApproval || waypoint.attackApproval.remaining <= 0) return;
  waypoint.attackApproval = { ...waypoint.attackApproval, remaining: waypoint.attackApproval.remaining - 1 };
  waypoint.attackUnsettled = true;
};

/** Whether a route re-planned after the prompt still asks for no more than the prompt showed. */
export const approvalCovers = (shown: WaypointAttackApproval | undefined, needed: WaypointAttackApproval | undefined): boolean =>
  !needed || (shown !== undefined && needed.remaining <= shown.remaining && (needed.ownerIds ?? []).every((id) => !shown.ownerIds || shown.ownerIds.includes(id)));

/** The attack handed over has left the queue: its approval is now spent for good. True once, when that needs saving. */
export const settleWaypointAttack = (waypoint: ApprovedWaypoint): boolean => {
  if (!waypoint.attackUnsettled) return false;
  delete waypoint.attackUnsettled;
  return true;
};

/**
 * The approval to save. An attack still filling its flag lives only in this tab, so a reload drops it: it is saved as
 * unspent, or the reload would ask about an attack the player had already approved.
 */
export const approvalToSave = (waypoint: ApprovedWaypoint): WaypointAttackApproval | undefined =>
  waypoint.attackApproval && waypoint.attackUnsettled
    ? { ...waypoint.attackApproval, remaining: waypoint.attackApproval.remaining + 1 }
    : waypoint.attackApproval;

/** The steps the server may replay while the player is away: up to the first attack the approval doesn't cover, each with whose land it is. */
export const approvedWireSteps = (
  waypoint: ApprovedWaypoint & { plan: Pick<WaypointPlan, "steps" | "reachable"> },
  state: Pick<ClientState, "tiles" | "me">
): WaypointWireStep[] => {
  if (!waypoint.plan.reachable) return [];
  const saved = approvalToSave(waypoint);
  const budget: ApprovedWaypoint = { ...(waypoint.trackBarbarian ? { trackBarbarian: true } : {}), ...(saved ? { attackApproval: saved } : {}) };
  const steps: WaypointWireStep[] = [];
  for (const [index, wire] of wireStepsForPlan(waypoint.plan.steps).entries()) {
    const step = waypoint.plan.steps[index]!;
    const ownerId = state.tiles.get(`${step.target.x},${step.target.y}`)?.ownerId;
    // An attack already won stays in: the server walks over our own land.
    const won = step.action === "ATTACK" && ownerId === state.me;
    if (!won && !waypointStepApproved(budget, step, ownerId)) break;
    if (!won) spendWaypointAttack(budget, step, ownerId);
    steps.push(step.action === "ATTACK" && ownerId && !won ? { ...wire, ownerId } : wire);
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
  return entry.steps ? { ...mine, remaining: Math.min(mine.remaining, left?.remaining ?? 0) } : mine;
};

export const newPlanStamp = (playerId: string): { planId: string; plannedAt: number } => {
  const plannedAt = Date.now();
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
