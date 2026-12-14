import crypto from "node:crypto";

import type { ClientCommandEnvelope, CommandQueuedMessage } from "@border-empires/client-protocol";
import type { CommandEnvelope } from "@border-empires/sim-protocol";
import type { GatewayCommandStore } from "../command-store/command-store.js";

type FrontierCommandType = "ATTACK" | "EXPAND";

type FrontierCommandMessage = {
  type: FrontierCommandType;
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  commandId?: string;
  clientSeq?: number;
  // docs/replenishment-update-plan.md D6: the player's chosen commitment for
  // a manual ATTACK, above the required floor. Ignored for EXPAND.
  commitManpower?: number;
};

export type GatewaySocketSession = {
  sessionId: string;
  playerId: string;
  nextClientSeq: number;
  // Disjoint from nextClientSeq's range (which the client also mints values
  // into) so a command the client never assigned a clientSeq to — e.g.
  // WAYPOINT_ENQUEUE, see dev-queue-waypoint-message.ts — can never land on
  // the same (player_id, client_seq) as an unrelated, independently-numbered
  // client command. Before this existed both sides counted up from 1, and a
  // background waypoint-queue resync racing a manual EXPAND click could
  // collide on the same seq: persistQueuedCommand's UNIQUE-constraint
  // fallback then treated the EXPAND as a duplicate of the waypoint command
  // and silently dropped it before it ever reached the simulation.
  nextServerAssignedClientSeq: number;
};

type SubmitFrontierCommandDeps = {
  recordGatewayEvent?: (level: "info" | "warn" | "error", event: string, payload: Record<string, unknown>) => void;
  createCommandId?: () => string;
  now?: () => number;
  commandStore: GatewayCommandStore;
  onCommandSubmitted?: (command: CommandEnvelope) => void;
  onCommandSubmitFailed?: (commandId: string) => void;
  onError?: (phase: string, err: unknown) => void;
  submitCommand: (command: CommandEnvelope) => Promise<void>;
  sendJson: (payload: unknown) => void;
};

type SubmitDurableCommandMessage<TType extends ClientCommandEnvelope["type"]> = {
  type: TType;
  payload: ClientCommandEnvelope["payload"];
  commandId?: string;
  clientSeq?: number;
};

export type SubmitDurableCommandDeps = SubmitFrontierCommandDeps;

export const submitDurableCommand = async <TType extends ClientCommandEnvelope["type"]>(
  session: GatewaySocketSession,
  message: SubmitDurableCommandMessage<TType>,
  deps: SubmitDurableCommandDeps
): Promise<void> => {
  const createCommandId = deps.createCommandId ?? (() => crypto.randomUUID());
  const now = deps.now ?? (() => Date.now());
  const clientSeq =
    typeof message.clientSeq === "number" ? message.clientSeq : (session.nextServerAssignedClientSeq -= 1);
  const envelope: ClientCommandEnvelope = {
    commandId: message.commandId ?? createCommandId(),
    clientSeq,
    issuedAt: now(),
    type: message.type,
    payload: message.payload
  };
  session.nextClientSeq = Math.max(session.nextClientSeq, clientSeq + 1);

  const queuedMessage: CommandQueuedMessage = {
    type: "COMMAND_QUEUED",
    commandId: envelope.commandId,
    clientSeq: envelope.clientSeq
  };
  const durableCommand: CommandEnvelope = {
    commandId: envelope.commandId,
    clientSeq: envelope.clientSeq,
    issuedAt: envelope.issuedAt,
    type: envelope.type,
    sessionId: session.sessionId,
    playerId: session.playerId,
    payloadJson: JSON.stringify(envelope.payload)
  };

  const receivedAt = now();
  const trace = (stage: string): void => {
    if (message.type !== "ATTACK" && message.type !== "EXPAND") return;
    deps.recordGatewayEvent?.("info", "gateway_frontier_stage", {
      commandId: envelope.commandId, clientSeq, playerId: session.playerId,
      actionType: message.type, stage, elapsedMs: now() - receivedAt
    });
  };
  trace("received");
  let storedQueued;
  try {
    storedQueued = await deps.commandStore.persistQueuedCommand(durableCommand, now());
    if (storedQueued.clientSeqTakenByOtherCommand) {
      // The client's seq is already another command's (its counter was rewound,
      // e.g. by a stale INIT). Store this one under a server-assigned seq, a
      // range the client never mints, instead of dropping it. The simulation
      // dedupes on (player, clientSeq) too, so it gets the new seq as well.
      const collidedCommandId = storedQueued.commandId;
      durableCommand.clientSeq = session.nextServerAssignedClientSeq -= 1;
      deps.recordGatewayEvent?.("warn", "gateway_command_client_seq_reassigned", {
        commandId: envelope.commandId,
        playerId: session.playerId,
        messageType: message.type,
        requestedClientSeq: envelope.clientSeq,
        assignedClientSeq: durableCommand.clientSeq,
        collidedCommandId
      });
      storedQueued = await deps.commandStore.persistQueuedCommand(durableCommand, now());
      if (storedQueued.clientSeqTakenByOtherCommand) throw new Error("server-assigned clientSeq already taken");
    }
  } catch (err) {
    trace("persist-failed");
    deps.onError?.("persist", err);
    deps.sendJson({
      type: "ERROR",
      commandId: envelope.commandId,
      code: "QUEUE_PERSIST_FAILED",
      message: "command could not be persisted by gateway"
    });
    return;
  }

  trace("persisted");
  deps.sendJson({
    ...queuedMessage,
    commandId: storedQueued.commandId,
    clientSeq: storedQueued.clientSeq
  });

  if (storedQueued.commandId !== envelope.commandId) {
    // A resend of a still-pending command under a new commandId: the stored
    // one answers for it, so this one is not submitted.
    deps.recordGatewayEvent?.("info", "gateway_command_deduped_by_client_seq", {
      commandId: envelope.commandId,
      playerId: session.playerId,
      messageType: message.type,
      clientSeq: envelope.clientSeq,
      storedCommandId: storedQueued.commandId
    });
    return;
  }
  // A resend of a command stored under a reassigned seq keeps the stored seq.
  durableCommand.clientSeq = storedQueued.clientSeq;

  try {
    trace("simulation-submit-start");
    deps.onCommandSubmitted?.(durableCommand);
    await deps.submitCommand(durableCommand);
    trace("simulation-submit-complete");
  } catch (error) {
    trace("simulation-submit-failed");
    const simulationEnded = error instanceof Error && error.message.toLowerCase().includes("season ended");
    const rejectionCode = simulationEnded ? "SEASON_ENDED" : "SIMULATION_UNAVAILABLE";
    const rejectionMessage = simulationEnded
      ? "the Sector Contest has ended; wait for the next world to begin"
      : "command could not be queued in simulation";
    deps.onCommandSubmitFailed?.(envelope.commandId);
    // markRejected is best-effort — a persistence failure must not suppress the
    // client error response or propagate as GATEWAY_INTERNAL_ERROR.
    try {
      await deps.commandStore.markRejected(
        envelope.commandId,
        now(),
        rejectionCode,
        rejectionMessage
      );
    } catch (markErr) {
      deps.onError?.("mark_rejected", markErr);
    }
    // sendJson is best-effort here — socket may have closed between submitCommand
    // failing and this point; a throw must not propagate as GATEWAY_INTERNAL_ERROR.
    try {
      deps.sendJson({
        type: "ERROR",
        commandId: envelope.commandId,
        code: rejectionCode,
        message: rejectionMessage
      });
    } catch (sendErr) {
      deps.onError?.("send_rejection", sendErr);
    }
  }
};

export const submitFrontierCommand = async (
  session: GatewaySocketSession,
  message: FrontierCommandMessage,
  deps: SubmitFrontierCommandDeps
): Promise<void> => {
  await submitDurableCommand(
    session,
    {
      type: message.type,
      payload: {
        fromX: message.fromX,
        fromY: message.fromY,
        toX: message.toX,
        toY: message.toY,
        ...(message.type === "ATTACK" && typeof message.commitManpower === "number" ? { commitManpower: message.commitManpower } : {})
      },
      ...(typeof message.commandId === "string" ? { commandId: message.commandId } : {}),
      ...(typeof message.clientSeq === "number" ? { clientSeq: message.clientSeq } : {})
    },
    deps
  );
};
