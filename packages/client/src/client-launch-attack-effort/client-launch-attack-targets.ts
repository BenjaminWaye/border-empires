// What the attack sheets say about a set of targets besides their odds: where the fights are, what each one costs, the
// war or truce they end, and which regiments they call (client-launch-attack-effort.ts).
import { attackEndsTruceOffer, attackWarWarning } from "../client-attack-war-warning/client-attack-war-warning.js";
import type { marchingFlagDrainNote } from "../client-attack-sheet-notes/client-attack-sheet-notes.js";
import { regimentCallGate, regimentCallLine, type RegimentCallPlan } from "../client-regiments/client-regiments-call-plan.js";
import { regimentWinCostLine } from "../client-regiments/client-regiments-battle-odds.js";
import { flankLine } from "../client-regiments/client-regiments-tactics.js";
import { endsProtectionNote } from "../client-newcomer-protection/client-newcomer-protection-confirm.js";
import type { ClientState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";

type OriginDeps = { pickOriginForTarget: (x: number, y: number) => Tile | undefined };

/** The launch and target tiles of every fight in the attack, for the nearby-war growth line. */
export const fightPoints = (targets: readonly Tile[], deps: OriginDeps): Array<{ x: number; y: number }> =>
  targets.flatMap((t) => {
    const origin = deps.pickOriginForTarget(t.x, t.y);
    return origin ? [origin, t] : [t];
  });

/** Each target's launch tile and price, for the marching-flag warning. */
export const strikesFor = (targets: readonly Tile[], spends: readonly number[], deps: OriginDeps): Parameters<typeof marchingFlagDrainNote>[1] =>
  targets.map((target, i) => ({ target, origin: deps.pickOriginForTarget(target.x, target.y), commit: spends[i] ?? 0 }));

/** The sheet's only subtitle: the truce offer the attack would end, "Starts war with House X" (client-attack-war-warning.ts), then the protection it ends. */
export const warSubtitle = (state: ClientState, ownerIds: ReadonlyArray<string | undefined>): { subtitle?: string } => {
  const warning = [attackEndsTruceOffer(state, ownerIds, Date.now()), attackWarWarning(state, ownerIds, Date.now())].filter(Boolean).join(" ");
  const protection = endsProtectionNote(state, ownerIds);
  return warning || protection ? { subtitle: [warning, protection].filter(Boolean).join(" · ") } : {};
};

export const lineOf = (plan: RegimentCallPlan | undefined): string => (plan ? regimentCallLine(plan) : "");
/** The regiments that go, what a win at `ratio` costs, then whether another flag flanks for them. */
export const leadOf = (plan: RegimentCallPlan | undefined, state: ClientState, origin: Tile | undefined, tile: Tile, ratio: number): string[] => {
  const line = lineOf(plan);
  return [line, regimentWinCostLine(`${tile.x},${tile.y}`, ratio), line && flankLine(state, origin, tile)];
};
export const gateOf = (plan: RegimentCallPlan | undefined): ReturnType<typeof regimentCallGate> => (plan ? regimentCallGate(plan) : undefined);
