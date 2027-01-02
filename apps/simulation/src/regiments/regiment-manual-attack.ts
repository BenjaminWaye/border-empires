// A player's own Attack in whole regiments while REGIMENTS_ENABLED is on (owner 2026-12-23: "make manual attacks
// use regiments too"). The same rule as a flag's attacks (shared regiments/regiment-flag-sizing.ts): one regiment
// at open garrisoned land, and the effort's 2, 3 or 4 regiments for every defending unit at guarded land. A tile
// that isn't garrisoned (frontier) is left as the player sent it. The effort the player picked in the attack
// sheet is a commitment over the tile's own cost (Normal 1x, Extra 1.5x, Double 2x); it is read back as that ratio
// and the attack's commitment replaced with the regiments it needs. When no flag in range holds them, the attack
// is refused with the tile and the regiments it needs, for guarded land only a range from the defence's rough
// size, so the refusal never gives away the defender's exact count.
// Flag-fired attacks (session "system-runtime:...") are sized by the flag itself (muster-regiment-sizing.ts).
import type { CommandEnvelope } from "@border-empires/sim-protocol";
import type { DomainPlayer, DomainTileState, FrontierCommandType } from "@border-empires/game-domain";
import { MUSTER_ATTACK_COST, REGIMENTS_UNPAID_TEXT, regimentEffortRatio, regimentWaitFor, regimentWaitText, regimentsEnabled } from "@border-empires/shared";
import { superTileActionTarget } from "../landmark-super-tile/landmark-super-tile.js";
import { parseFrontierPayload } from "../runtime-command-parsers.js";
import { simulationTileKey } from "../seed-state/seed-state.js";
import { rememberPoorOddsTargets } from "../ai-attack-odds/poor-odds-memory.js";
import { regimentBattleGround } from "./regiment-battle-attack.js";
import { countAiBattleRefused } from "../ai-attack-odds/ai-attack-odds-runtime.js";
import { aiBattleCost, commitFromFlag, regimentTileNeed, type RegimentSizingDeps } from "../runtime-muster-tick/muster-regiment-sizing.js";

export type RegimentManualAttackDeps = RegimentSizingDeps & {
  resolveMusterSource: (playerId: string, originKey: string, required: number, preferred?: string) => { sourceKey: string; available: number } | undefined;
  rejectCommand: (command: CommandEnvelope, code: string, message: string) => void;
  enabled?: boolean;
  /** True while the House can't pay its regiments: they don't attack (shared regiment-coin-upkeep.ts). */
  unpaid?: (player: DomainPlayer) => boolean;
};

/**
 * An AI House's planner attacks from its pool-filled flags, so only land regiments guard changes its commitment: it
 * brings what its flags bring there (aiBattleCost), or the attack is refused and the planner looks elsewhere.
 * Before this it sent the tile's own 60 manpower at guarded land, at 0% odds (playtest 2026-12-27).
 */
const aiSizedAttack = (deps: RegimentManualAttackDeps, command: CommandEnvelope, target: DomainTileState, payload: NonNullable<ReturnType<typeof parseFrontierPayload>>): CommandEnvelope | undefined => {
  const commitManpower = aiBattleCost(deps, target, command.playerId);
  if (commitManpower <= deps.requiredMusterForTarget(target, command.playerId)) return command;
  const preferred = payload.musterSourceX != null && payload.musterSourceY != null ? simulationTileKey(payload.musterSourceX, payload.musterSourceY) : undefined;
  if (!deps.resolveMusterSource(command.playerId, simulationTileKey(payload.fromX, payload.fromY), commitManpower, preferred)) {
    countAiBattleRefused();
    // The planner's worker can't see a flag holding frontier land, and would pick the same tile again.
    if (target.ownershipState === "FRONTIER") rememberPoorOddsTargets(deps.tiles, command.playerId, [simulationTileKey(target.x, target.y)], command.issuedAt);
    deps.rejectCommand(command, "INSUFFICIENT_REGIMENTS", `Needs ${commitManpower} manpower for (${target.x}, ${target.y})`);
    return undefined;
  }
  return { ...command, payloadJson: JSON.stringify({ ...(JSON.parse(command.payloadJson) as Record<string, unknown>), commitManpower }) };
};

/** The command to run: unchanged, or an ATTACK with the commitment its battle takes; undefined when it was refused. */
export const regimentSizedManualAttack = (deps: RegimentManualAttackDeps, command: CommandEnvelope, actionType: FrontierCommandType): CommandEnvelope | undefined => {
  if (actionType !== "ATTACK" || !(deps.enabled ?? regimentsEnabled()) || command.sessionId.startsWith("system-runtime:")) return command;
  const player = deps.players.get(command.playerId);
  if (!player || player.id.startsWith("barbarian")) return command;
  if (player.isAi === false && deps.unpaid?.(player)) {
    deps.rejectCommand(command, "INSUFFICIENT_REGIMENTS", REGIMENTS_UNPAID_TEXT);
    return undefined;
  }
  const payload = parseFrontierPayload(command.payloadJson);
  const clicked = payload ? deps.tiles.get(simulationTileKey(payload.toX, payload.toY)) : undefined;
  const target = clicked ? superTileActionTarget(deps.tiles, clicked) : undefined;
  if (!payload || !target || !target.ownerId || target.ownerId === command.playerId || !regimentBattleGround(target)) return command;
  if (player.isAi) return aiSizedAttack(deps, command, target, payload);
  const floor = Math.max(1, deps.requiredMusterForTarget(target, command.playerId));
  const ratio = regimentEffortRatio(payload.commitManpower !== undefined ? (payload.commitManpower * MUSTER_ATTACK_COST) / floor : undefined);
  const need = regimentTileNeed(deps, target, command.playerId, ratio);
  const originKey = simulationTileKey(payload.fromX, payload.fromY);
  const preferred = payload.musterSourceX != null && payload.musterSourceY != null ? simulationTileKey(payload.musterSourceX, payload.musterSourceY) : undefined;
  // The flag in reach the attack would draw on, and what its strongest N regiments hold (worn ones count as whole).
  const source = deps.resolveMusterSource(command.playerId, originKey, 1, preferred);
  const sourceRegiments = source ? deps.tiles.get(source.sourceKey)?.muster?.regiments : undefined;
  const commitManpower = (source ? commitFromFlag(need, sourceRegiments) : undefined) ?? need.manpower;
  if (!deps.resolveMusterSource(command.playerId, originKey, commitManpower, source?.sourceKey ?? preferred)) {
    const wait = regimentWaitFor(target.x, target.y, need.defenders === undefined ? need.regiments : need.floorRegiments, ratio, need.defenders);
    deps.rejectCommand(command, "INSUFFICIENT_REGIMENTS", regimentWaitText(wait, sourceRegiments?.length ?? 0));
    return undefined;
  }
  const raw = JSON.parse(command.payloadJson) as Record<string, unknown>;
  return { ...command, payloadJson: JSON.stringify({ ...raw, commitManpower }) };
};
