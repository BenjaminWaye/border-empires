import { describe, expect, it } from "vitest";
import type { TechInfo } from "../client-types.js";
import { manifestCostAfterCommission, manifestDetailHtml, manifestHeadRightHtml } from "./client-hud-v2-manifest.js";

const tech = (id: string, gold: number): TechInfo => ({
  id, name: id, tier: 1, branch: "economy", prereqIds: [], description: "", mods: {},
  requirements: { gold, resources: {}, canResearch: true }
});

describe("Manifest price escalation is shown before you commission", () => {
  // Playtest (oldphone, optimiser): 10 → 40 → 70 → 100 with no warning that each commission raises the next price.
  it("follows the server's price table: +30 per commission at first", () => {
    expect(manifestCostAfterCommission(new Set(["a"]), "x")).toBe(70);
    expect(manifestCostAfterCommission(new Set(["a", "b"]), "x")).toBe(100);
  });

  // Regression (fast playtest run 13, pt-techtree): Imperial Exchange said "Next after this: 130 Coin", then the price was
  // 170: the Ambaric Transformer it brings along counts too.
  it("counts the Ambaric Transformer some Manifests bring along", () => {
    expect(manifestCostAfterCommission(new Set(["a", "b", "c"]), "urban-mintworks")).toBe(170);
    expect(manifestCostAfterCommission(new Set(["a", "b", "c", "plastics"]), "radar")).toBe(170);
  });

  // Six-player playtest 2026-12-31, pt-techtree: the header said only "Next 70 Coin".
  it("says in the header when you can afford the next one, and nothing once you can", () => {
    const head = (gold: number) => manifestHeadRightHtml({ techs: [tech("next", 70)], owned: new Set(), gold, netPerMinute: 66 / 1_440 }, new Date(2026, 11, 31, 0, 0).getTime());
    expect(head(4)).toContain("Next <b>70 Coin</b> about Fri 00:00 · ");
    expect(head(70)).toContain("Next <b>70 Coin</b> · ");
  });

  // Owner decision 2026-12-30: a waystation's Manifest is held but not counted in the price.
  it("works on from the price, not from how many are held", () => {
    const tooling = tech("tooling", 10);
    const html = manifestDetailHtml({ techs: [tech("gift", 10), tooling], owned: new Set(["gift"]), selectedId: tooling.id, closedLanes: new Set(), gold: 50, choices: new Set([tooling.id]), afcTier: 0 });
    expect(html).toContain("Next after this: 40 Coin");
    expect(manifestHeadRightHtml({ techs: [tech("gift", 10), tooling, tech("next", 10)], owned: new Set(["gift", "tooling"]), pendingId: "tooling" })).toContain("Next <b>40 Coin</b>");
  });

  it("puts the next price beside an available Manifest's Commission button", () => {
    const tooling = tech("tooling", 40);
    const html = manifestDetailHtml({ techs: [tech("seed", 10), tooling], owned: new Set(["seed"]), selectedId: tooling.id, closedLanes: new Set(), gold: 50, choices: new Set([tooling.id]), afcTier: 0 });
    expect(html).toContain("Commission · 40 Coin");
    expect(html).toContain("Next after this: 70 Coin");
  });

  // Playtest 2026-11-16: the Calculating Engine's 10% never showed in the Manifest prices.
  it("shows the Calculating Engine discount on the price and the next price", () => {
    const discounted = (id: string): TechInfo => ({ ...tech(id, 36), requirements: { gold: 36, goldBeforeDiscount: 40, goldDiscountFraction: 0.1, resources: {}, canResearch: true } });
    const tooling = discounted("tooling");
    const input = { techs: [tech("seed", 10), tooling], owned: new Set(["seed"]), selectedId: tooling.id, closedLanes: new Set<string>(), gold: 50, choices: new Set([tooling.id]), afcTier: 0 };
    const html = manifestDetailHtml(input);
    expect(html).toContain("Commission · 36 Coin");
    expect(html).toContain("Price 36 Coin (40 − 10% Calculating Engine)");
    expect(html).toContain("Next after this: 63 Coin");
    expect(manifestHeadRightHtml(input)).toContain("Next <b>36 Coin</b> (40 − 10% Calculating Engine)");
  });

  it("does not show it on a commissioned Manifest", () => {
    const seed = tech("seed", 10);
    const html = manifestDetailHtml({ techs: [seed], owned: new Set(["seed"]), selectedId: seed.id, closedLanes: new Set(), gold: 50, choices: new Set(), afcTier: 0 });
    expect(html).not.toContain("Next after this");
  });

  // Playtest 2026-11-18: a greyed Commission button was a dead end; say when coin covers it, in coin per day.
  it("says how much more coin an unaffordable Manifest needs and when it arrives", () => {
    const tooling = { ...tech("tooling", 40), requirements: { gold: 40, resources: {}, canResearch: false } };
    const input = { techs: [tech("seed", 10), tooling], owned: new Set(["seed"]), selectedId: tooling.id, closedLanes: new Set<string>(), gold: 10, choices: new Set([tooling.id]), afcTier: 0 };
    expect(manifestDetailHtml({ ...input, netPerMinute: 24 / 1440 })).toContain("Need 30 more Coin · +24.0/day");
    expect(manifestDetailHtml({ ...input, netPerMinute: 0 })).toContain("Need 30 more Coin · +0.0/day · feed a town for Coin");
    expect(manifestDetailHtml({ ...input, gold: 50, netPerMinute: 1 })).not.toContain("v2m-coin-short");
  });

  // Fast playtest run 3, pt-oldphone: the guide named Industrial Tooling, the Commission button another Manifest.
  it("opens on the guide's pick, else the first one open", () => {
    const at = (ids: string[], selectedId = "") => manifestDetailHtml({ techs: ids.map((id) => tech(id, 10)), owned: new Set(), selectedId, closedLanes: new Set(), gold: 10, choices: new Set(ids), afcTier: 0 });
    expect(at(["seed", "trade"])).toContain('data-v2-manifest-commission="trade"');
    expect(at(["seed", "trade"], "seed")).toContain('data-v2-manifest-commission="seed"');
    expect(at(["seed", "other"])).toContain('data-v2-manifest-commission="seed"');
  });
});
