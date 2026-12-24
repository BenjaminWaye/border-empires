// What the player said yes to when Expand To asked "Attack on the way?". It used to be one yes for the whole route,
// and the route is re-planned every step: a quote of 1 attack ran to 12 against a House that had taken the target
// since it was last seen (fix check 2026-12-24, pt-explorer). A yes now covers the quoted number of attacks on the
// quoted owners; anything more parks the waypoint until the player approves again.
import type { WaypointPlan, WaypointStep } from "@border-empires/shared";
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

/** One approved attack was handed to the attack queue. */
export const spendWaypointAttack = (waypoint: ApprovedWaypoint, step: Pick<WaypointStep, "action">): void => {
  if (step.action !== "ATTACK" || !waypoint.attackApproval || waypoint.attackApproval.remaining <= 0) return;
  waypoint.attackApproval = { ...waypoint.attackApproval, remaining: waypoint.attackApproval.remaining - 1 };
  waypoint.attackUnsettled = true;
};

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

/** The steps the server may replay while the player is away: up to the first attack the approval doesn't cover. */
export const approvedSteps = <S extends Pick<WaypointStep, "action">>(waypoint: ApprovedWaypoint, steps: readonly S[]): S[] => {
  if (waypoint.trackBarbarian) return [...steps];
  let left = approvalToSave(waypoint)?.remaining ?? 0;
  const end = steps.findIndex((step) => step.action === "ATTACK" && left-- <= 0);
  return end < 0 ? [...steps] : steps.slice(0, end);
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
