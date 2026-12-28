import type { CommandEnvelope } from "@border-empires/sim-protocol";
import type { DomainTileState } from "@border-empires/game-domain";
import { wrappedChebyshevDistance } from "@border-empires/shared";
import { MUSTER_FUNDING_RANGE } from "../muster-siege-guard/muster-siege-guard.js";
import { lockSourceFromSessionId } from "../runtime-types.js";

/**
 * How long a flag's own search waits after the player's own attack was refused for want of its manpower.
 * Long enough to stage a frontier attack's cost again; the client re-sends the attack once the flag holds it.
 */
export const OWN_ORDER_HOLD_MS = 60_000;

export type UnfundedAttackContext = {
  now: () => number;
  tiles: ReadonlyMap<string, DomainTileState>;
  musterTilesByOwner: ReadonlyMap<string, ReadonlySet<string>>;
  musterAdvanceCooldowns: Map<string, number>;
  onMusterRemoteBlocked: (() => void) | undefined;
  onMusterRemoteBlockedBarbarian: (() => void) | undefined;
};

/**
 * Bookkeeping for an ATTACK no flag could pay for. The player's own order comes before the flag's: an ADVANCE,
 * MARCH or Hold the border flag spent the manpower while the company walked to the front, so a direct attack was
 * refused again and again (fast playtest run 4, two of six players). The flags that could fund it stop looking
 * for targets of their own for OWN_ORDER_HOLD_MS while they keep filling. AI Houses and automated attacks change nothing.
 */
export const noteUnfundedAttack = (
  context: UnfundedAttackContext,
  command: Pick<CommandEnvelope, "sessionId">,
  attack: { player: { id: string; isAi?: boolean | undefined }; from: { x: number; y: number }; targetOwnerId: string | undefined }
): void => {
  context.onMusterRemoteBlocked?.();
  const { player, from } = attack;
  if (player.id.startsWith("barbarian-")) {
    if (!attack.targetOwnerId?.startsWith("barbarian-")) context.onMusterRemoteBlockedBarbarian?.();
    return;
  }
  if (player.isAi === true || lockSourceFromSessionId(command.sessionId) !== "player") return;
  const holdUntil = context.now() + OWN_ORDER_HOLD_MS;
  for (const flagKey of context.musterTilesByOwner.get(player.id) ?? []) {
    const flag = context.tiles.get(flagKey);
    if (!flag || wrappedChebyshevDistance(flag.x, flag.y, from.x, from.y) > MUSTER_FUNDING_RANGE) continue;
    context.musterAdvanceCooldowns.set(flagKey, Math.max(context.musterAdvanceCooldowns.get(flagKey) ?? 0, holdUntil));
  }
};
