// Regression (fast playtest run 11, pt-grandparent): the charter's FOOD bill was only learned after the permanent choice.
import { describe, expect, it } from "vitest";
import type { DomainTileState } from "@border-empires/game-domain";
import { techEntryById } from "../tech-domain-bridge/tech-domain-catalogs.js";
import { afcInstallationPreviews } from "./afc-installation-previews.js";

const mine = (x: number, y: number, extra: Partial<DomainTileState> = {}): DomainTileState =>
  ({ x, y, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED", ...extra }) as DomainTileState;
const town = (x: number, y: number, extra: Record<string, unknown> = {}, tile: Partial<DomainTileState> = {}): DomainTileState =>
  mine(x, y, { town: { type: "MARKET", populationTier: "TOWN", ...extra } as unknown as NonNullable<DomainTileState["town"]>, ...tile });
const player = (domainIds: string[]) => ({ id: "me", techIds: new Set([...techEntryById.values()].filter((tech) => tech.tier <= 2).map((tech) => tech.id)), domainIds: new Set(domainIds), afcUpgradeRuleset: "afc-v1" as const });
const charter = (tiles: DomainTileState[]): string | undefined => afcInstallationPreviews(player(["afc-dominion-1"]), tiles)["afc-dominion-2"];

describe("Colonial Charter preview", () => {
  it("says how many engines come and the FOOD slots they take", () => {
    expect(charter([town(5, 5), mine(6, 5), town(20, 20), mine(21, 20)])).toBe("Current delivery: 2 Incubation Engines, taking 2 FOOD slots. Each town you add takes 1 FOOD slot more.");
    expect(charter([town(5, 5), mine(6, 5)])).toContain("1 Incubation Engine, taking 1 FOOD slot.");
  });

  it("leaves out towns the charter passes over", () => {
    const engine = mine(6, 5, { economicStructure: { ownerId: "me", type: "INCUBATION_ENGINE", status: "active" } } as Partial<DomainTileState>);
    const passed = [
      town(5, 5), engine, mine(4, 5), // has an engine
      town(20, 20), // no open plot
      town(30, 30, { populationTier: "SETTLEMENT" }), mine(31, 30),
      town(40, 40, {}, { ownershipState: "FRONTIER" }), mine(41, 40),
      town(50, 50, {}, { ownerId: "rival" }), mine(51, 50)
    ];
    passed.push(town(60, 60), mine(61, 60), mine(62, 60, { ownerId: "rival", naturalWonder: { type: "x" } } as unknown as Partial<DomainTileState>)); // only plot beside a rival's relic
    expect(charter(passed)).toBe("Current delivery: none. Each town you add takes 1 FOOD slot more.");
  });

  it("keeps the other choice's preview at that tier, and is gone once the choice is made", () => {
    const tiles = [town(5, 5), mine(6, 5)];
    expect(Object.keys(afcInstallationPreviews(player(["afc-dominion-1"]), tiles)).sort()).toEqual(["afc-dominion-2", "afc-exchequer-2"]);
    expect(afcInstallationPreviews(player(["afc-dominion-1", "afc-dominion-2"]), tiles)["afc-dominion-2"]).toBeUndefined();
  });
});
