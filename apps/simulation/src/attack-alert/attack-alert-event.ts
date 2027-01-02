import type { RegimentBattleResult } from "../regiments/regiment-battle-attack.js";
import type { CommandEnvelope, SimulationEvent } from "@border-empires/sim-protocol";

type Point = { x: number; y: number };

/** Tells the defender an attack is on its way: who, from where, when it lands and the attacker's odds. */
export const attackAlertEvent = (input: {
  command: Pick<CommandEnvelope, "commandId" | "playerId">;
  defenderOwnerId: string;
  attackerName: string;
  origin: Point;
  target: Point;
  resolvesAt: number;
  winChance: number | undefined;
  transitEndsAt: number | undefined;
  /** A battle of regiments against a human: how it goes and what weighs in it, so the tile can show it under way. */
  battle?: Pick<RegimentBattleResult, "course" | "why"> | undefined;
}): SimulationEvent => ({
  eventType: "PLAYER_MESSAGE",
  commandId: input.command.commandId,
  playerId: input.defenderOwnerId,
  messageType: "ATTACK_ALERT",
  payloadJson: JSON.stringify({
    type: "ATTACK_ALERT",
    attackerId: input.command.playerId,
    attackerName: input.attackerName,
    x: input.target.x,
    y: input.target.y,
    fromX: input.origin.x,
    fromY: input.origin.y,
    resolvesAt: input.resolvesAt,
    // The attacker's locked odds (the roll was already made). Shared with the defender so the battle card can show both
    // sides' chances; attackerWon is deliberately not included;
    // a battle's rounds do show where it ends, but only as the tile plays them (owner 2027-01-01).
    ...(input.winChance !== undefined ? { winChance: input.winChance } : {}),
    ...(input.battle?.course ? { battleCourse: input.battle.course, factors: input.battle.why.factors } : {}),
    ...(input.transitEndsAt !== undefined ? { transitEndsAt: input.transitEndsAt } : {})
  })
});
