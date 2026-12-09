// @vitest-environment happy-dom
// Regression (Playtest Run 6, pt-warlord): the battle screen read "Effective 10 vs 15" beside odds that formula
// can't give. The server's strengths (atkEff/defEff) leave out the committed effort, which scales the odds
// (applyOddsScale, commit / floor); at Extra or Double the strengths and the odds disagreed.
import { describe, expect, it } from "vitest";
import { applyOddsScale, combatWinChance, commitOddsMultiplier } from "@border-empires/shared";
import type { Tile, TileCombatBreakdown } from "../client-types.js";
import { breakdownMatchingOdds } from "./client-hud-v2-battle-odds.js";
import { liveBattleBreakdown, previewOddsAtEffort } from "./client-hud-v2-battle-runtime.js";
import { battlePreviewHtml } from "./client-hud-v2-battle.js";
import { attackEffortFloorForTarget } from "../client-attack-commit/client-attack-commit.js";
import { winChanceAtCommit } from "../client-queue-logic/client-attack-preview-logic.js";

const side = (effective: number): TileCombatBreakdown["attacker"] =>
  ({ base: 10, infrastructure: [], infrastructureMult: 1, effectiveBase: 10, battle: [], battleMult: 1, effective });
/** The server preview for a 10 vs 15 fight: odds from the strengths, before any effort. */
const preview: TileCombatBreakdown = { winChance: combatWinChance(10, 15), attacker: side(10), defender: side(15) };
/** Odds the Effective numbers on a breakdown imply, through the same formula the server uses. */
const implied = (b: TileCombatBreakdown | undefined): number => combatWinChance(b?.attacker.effective ?? 0, b?.defender.effective ?? 0);
const settled = { x: 4, y: 5, ownerId: "elin", ownershipState: "SETTLED", terrain: "LAND" } as Tile;
const efforts = (active: string) => ["normal", "extra", "double"].map((key) => ({ key, label: key, amount: 0, active: key === active }));

describe("battle strengths agree with the odds shown", () => {
  it("at Normal effort the preview's strengths already give its odds: nothing added", () => {
    const odds = previewOddsAtEffort({ manpowerCap: 10_000 }, settled, preview, efforts("normal"));
    expect(odds).toBeCloseTo(preview.winChance, 9);
    expect(breakdownMatchingOdds(preview, odds)).toMatchObject({ attacker: { effective: 10, battle: [] } });
  });

  it("at Double effort the attacker's Effective rises to the odds the sheet promises", () => {
    const odds = previewOddsAtEffort({ manpowerCap: 10_000 }, settled, preview, efforts("double"));
    const floor = attackEffortFloorForTarget(settled);
    // The same win chance the effort sheet shows for Double (stickyCommitWinChance -> winChanceAtCommit).
    expect(odds).toBeCloseTo(winChanceAtCommit({}, settled, preview.winChance, Math.ceil(floor * 2)), 9);
    const shown = breakdownMatchingOdds(preview, odds);
    expect(implied(shown)).toBeCloseTo(odds ?? 0, 6);
    expect(shown?.attacker.battle.at(-1)).toMatchObject({ label: "Effort" });
    expect(shown?.defender.effective).toBe(15);
  });

  it("a locked result at Double (strengths 10 vs 15, odds scaled by the commitment) shows strengths that give its odds", () => {
    const locked = applyOddsScale(combatWinChance(10, 15), commitOddsMultiplier(240, 120));
    const live = liveBattleBreakdown({ winChance: locked, attackerEffective: 10, defenderEffective: 15, defenderOwnerId: "elin", breakdown: preview });
    expect(live?.winChance).toBe(locked);
    expect(implied(live)).toBeCloseTo(locked, 6);
  });

  it("the rendered Effective numbers match the ring's odds", () => {
    const locked = applyOddsScale(combatWinChance(10, 15), 2);
    const live = liveBattleBreakdown({ winChance: locked, attackerEffective: 10, defenderEffective: 15, defenderOwnerId: "elin", breakdown: preview });
    const you = { id: "me", name: "Me", color: undefined, role: "YOU", sub: "" };
    const html = battlePreviewHtml({ title: "Plains", coords: { x: 4, y: 5 }, you, them: { ...you, id: "elin" }, breakdown: live, winPct: Math.round(locked * 100), efforts: [], commit: undefined });
    const effective = [...html.matchAll(/<span>Effective<\/span><b>(\d+)<\/b>/g)].map((m) => Number(m[1]));
    expect(effective).toEqual([Math.round(live?.attacker.effective ?? 0), 15]);
    expect(effective[0]).toBeGreaterThan(10);
  });

  it("leaves a breakdown alone when the odds can't come from a strength", () => {
    expect(breakdownMatchingOdds(preview, 1)).toBe(preview);
    expect(breakdownMatchingOdds({ ...preview, defender: side(0), winChance: 1 })).toMatchObject({ attacker: { effective: 10 } });
  });

  it("at Double into a shield flag, the shield keeps its own row instead of shrinking the effort's", () => {
    // The server's preview odds sit below its strengths: the enemy's shield flag.
    const shielded: TileCombatBreakdown = { ...preview, winChance: applyOddsScale(combatWinChance(10, 15), 0.5) };
    const odds = previewOddsAtEffort({ manpowerCap: 10_000 }, settled, shielded, efforts("double"));
    const shown = breakdownMatchingOdds(breakdownMatchingOdds(shielded), odds, "Effort");
    const rows = shown?.attacker.battle ?? [];
    expect(rows.map((r) => r.label)).toEqual(["Enemy shield flag", "Effort"]);
    expect(rows[0]?.mult).toBeLessThan(1);
    // The effort row alone is what Double is worth on an unshielded target.
    const unshielded = breakdownMatchingOdds(preview, previewOddsAtEffort({ manpowerCap: 10_000 }, settled, preview, efforts("double")));
    expect(rows[1]?.mult).toBeCloseTo(unshielded?.attacker.battle.at(-1)?.mult ?? 0, 6);
    expect(implied(shown)).toBeCloseTo(odds ?? 0, 6);
  });
});
