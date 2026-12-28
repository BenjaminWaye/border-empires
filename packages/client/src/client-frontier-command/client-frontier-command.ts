import type { ClientState } from "../client-state/client-state.js";

type FrontierActionState = Pick<ClientState, "actionCurrent" | "nextCommandClientSeq">;

const fallbackCommandId = (clientSeq: number, now: () => number): string => `frontier-${now()}-${clientSeq}`;

export const createNextFrontierCommandIdentity = (
  state: Pick<ClientState, "nextCommandClientSeq">,
  now: () => number = () => Date.now()
): { commandId: string; clientSeq: number } => {
  const clientSeq = state.nextCommandClientSeq;
  state.nextCommandClientSeq += 1;
  const commandId = globalThis.crypto?.randomUUID?.() ?? fallbackCommandId(clientSeq, now);
  return { commandId, clientSeq };
};

export const applyGatewayRecoveryNextClientSeq = (
  state: Pick<ClientState, "nextCommandClientSeq">,
  nextClientSeq: unknown
): void => {
  if (typeof nextClientSeq !== "number" || !Number.isFinite(nextClientSeq)) return;
  // Never rewind: the INIT's value can be read before a command this client
  // sent meanwhile was stored, and reusing that seq collides with it.
  state.nextCommandClientSeq = Math.max(1, state.nextCommandClientSeq, Math.trunc(nextClientSeq));
};

export const bindQueuedFrontierCommandIdentity = (
  state: FrontierActionState,
  message: { commandId?: unknown; clientSeq?: unknown }
): boolean => {
  if (typeof message.clientSeq === "number" && Number.isFinite(message.clientSeq)) {
    state.nextCommandClientSeq = Math.max(state.nextCommandClientSeq, Math.trunc(message.clientSeq) + 1);
  }
  if (!state.actionCurrent) return false;
  if (
    typeof message.commandId === "string" &&
    state.actionCurrent.commandId === message.commandId &&
    typeof message.clientSeq === "number" &&
    Number.isFinite(message.clientSeq)
  ) {
    // Matched by id first: the gateway may have reassigned this command's seq.
    state.actionCurrent.clientSeq = Math.trunc(message.clientSeq);
    return true;
  }
  if (typeof message.clientSeq === "number" && Number.isFinite(message.clientSeq) && state.actionCurrent.clientSeq === Math.trunc(message.clientSeq)) {
    if (typeof message.commandId === "string" && message.commandId) state.actionCurrent.commandId = message.commandId;
    return true;
  }
  if (!state.actionCurrent.commandId && typeof message.commandId === "string" && message.commandId) {
    state.actionCurrent.commandId = message.commandId;
    return true;
  }
  return false;
};

export const matchesCurrentFrontierCommand = (
  state: Pick<ClientState, "actionCurrent">,
  commandId: unknown,
  // COMBAT_RESULT/COMBAT_START are broadcast to both sides of a fight, so a
  // defending client -- which never submitted anything and so has no
  // actionCurrent at all -- must still accept them (see
  // client-network.tiles-revision-regression.test.ts's ATTACK-defender
  // case). ACTION_ACCEPTED/FRONTIER_RESULT are different: they only ever ack
  // a command *this* client submitted, so nothing in flight (actionCurrent
  // undefined) means the message cannot belong to us and must not be
  // adopted. Pass requireActionInFlight: true for those two.
  requireActionInFlight = false
): boolean => {
  if (typeof commandId !== "string" || !commandId) return true;
  if (!state.actionCurrent) return !requireActionInFlight;
  return !state.actionCurrent.commandId || state.actionCurrent.commandId === commandId;
};

/**
 * Whether the expansion waiting in the dispatch slot is the one that took `targetKey`. The tile sent and the tile the
 * server answers for (actionTargetKey, set when it accepts) differ when a relic's outer tile was claimed: the whole
 * relic is claimed through its centre.
 */
export const currentExpandCovers = (
  state: Pick<ClientState, "actionInFlight" | "actionCurrent" | "actionTargetKey">,
  targetKey: string,
  keyFor: (x: number, y: number) => string
): boolean => {
  const current = state.actionCurrent;
  if (!state.actionInFlight || current?.actionType !== "EXPAND") return false;
  return state.actionTargetKey === targetKey || keyFor(current.x, current.y) === targetKey;
};

/** Whether the attack in the dispatch slot was on `targetKey` and its fight is over by `nowMs`, so a tile update can settle it. */
export const currentAttackResolvedAt = (
  state: Pick<ClientState, "actionInFlight" | "actionCurrent" | "combatStartAck" | "capture">,
  targetKey: string,
  keyFor: (x: number, y: number) => string,
  nowMs: number
): boolean => {
  const current = state.actionCurrent;
  if (!state.actionInFlight || current?.actionType !== "ATTACK" || keyFor(current.x, current.y) !== targetKey || !state.combatStartAck) return false;
  if (!state.capture || keyFor(state.capture.target.x, state.capture.target.y) !== targetKey) return false;
  return nowMs >= state.capture.resolvesAt;
};
