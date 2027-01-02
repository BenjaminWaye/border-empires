// What the March card says of its odds beyond one percentage (six-player playtest 2027-01-01, pt-predator): the chance
// with the regiments that can really be had, and what counts most against the attack. They marched five minutes at a
// town on "29%" before the Assault screen, at the walls, said the defender had a factory they lacked.
import type { FrontierCombatSideBreakdown } from "@border-empires/shared";
import type { GoGate } from "../client-march-sheet-truth/client-march-sheet-truth.js";
import { regimentEffortRatioFor } from "../client-muster-advance-effort/client-muster-advance-effort.js";
import type { MusterCommitPreset } from "../client-muster-commit-tab/client-muster-commit-tab.js";
import { openingRegimentPreset } from "./client-regiments-attack-need.js";
import { regimentBattleWinChanceWith } from "./client-regiments-battle-odds.js";
import type { RegimentCallPlan } from "./client-regiments-call-plan.js";

/** Regiments the march can really bring, when that is fewer than its effort takes and still beats the defenders' number. */
export const shortHanded = (targetKey: string, plan: RegimentCallPlan | undefined): { count: number; winChance: number } | undefined => {
  if (!plan || plan.missing <= 0) return undefined;
  const count = plan.need - plan.missing;
  const winChance = regimentBattleWinChanceWith(targetKey, count);
  return winChance === undefined ? undefined : { count, winChance };
};

/** "Win chance 30% with the 3 you can raise · 87% with 6"; undefined when all can be had (the plain line serves). */
export const shortHandedOddsLine = (targetKey: string, plan: RegimentCallPlan | undefined, fullChance: number | undefined): string | undefined => {
  const short = shortHanded(targetKey, plan);
  if (!short || !plan) return undefined;
  const full = fullChance === undefined ? "" : ` · ${Math.round(fullChance * 100)}% with ${plan.need}`;
  return `Win chance ${Math.round(short.winChance * 100)}% with the ${short.count} you can raise${full}`;
};

/** The gate's button names how many go ("Send 3"): "Send anyway" promised the full number's odds. */
export const shortHandedGate = (targetKey: string, plan: RegimentCallPlan, gate: GoGate, otherwise: string): GoGate => {
  const short = shortHanded(targetKey, plan);
  return short ? { ...gate, overrideLabel: `Send ${short.count}`, sends: true } : { ...gate, overrideLabel: otherwise };
};

/**
 * The effort a march opens on: all that can be raised when it outnumbers the defenders, before Light's smaller force. The
 * list said 76%, the card opened at 13%, and three regiments had 47% (six-player playtest 2027-01-01, pt-predator).
 */
export const openingMarchPreset = (targetKey: string, callAt: (ratio: number) => RegimentCallPlan | undefined): MusterCommitPreset =>
  shortHanded(targetKey, callAt(regimentEffortRatioFor("normal"))) ? "normal" : openingRegimentPreset(callAt);

const WORTH_NAMING = 1.25;
const MISSING = "Attacker missing ";
const withArticle = (name: string): string => `${/^[AEIOU]/.test(name) ? "an" : "a"} ${name}`;

/** What helps the defender most, and the way past it when there is one; "" when nothing weighs much. */
export const marchAgainstLine = (defender: FrontierCombatSideBreakdown | undefined): string => {
  const worst = [...(defender?.infrastructure ?? []), ...(defender?.battle ?? [])].reduce<{ label: string; mult: number } | undefined>((best, entry) => (!best || entry.mult > best.mult ? entry : best), undefined);
  if (!worst || worst.mult < WORTH_NAMING) return "";
  const times = `×${Number(worst.mult.toFixed(2))} defence`;
  return worst.label.startsWith(MISSING) ? `They have ${withArticle(worst.label.slice(MISSING.length))}: ${times} until you build one` : `Against you: ${worst.label}, ${times}`;
};
