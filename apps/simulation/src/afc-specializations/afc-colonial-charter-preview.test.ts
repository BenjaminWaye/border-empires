// Regressions: the charter's FOOD bill was only learned after the permanent choice (fast playtest run 11, pt-grandparent),
// then its count was out of date by the time of the choice (run 12, pt-oldphone).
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
  it("states the rule per town, so it can't go stale as towns grow", () => {
    const rule = "Each garrisoned town with an open plot and no Incubation Engine gets one, once. New towns too. Each takes 1 FOOD slot.";
    expect(charter([town(5, 5), mine(6, 5)])).toBe(rule);
    expect(charter([town(5, 5), mine(6, 5), town(20, 20), mine(21, 20)])).toBe(rule);
  });

  it("keeps the other choice's preview at that tier, and is gone once the choice is made", () => {
    const tiles = [town(5, 5), mine(6, 5)];
    expect(Object.keys(afcInstallationPreviews(player(["afc-dominion-1"]), tiles)).sort()).toEqual(["afc-dominion-2", "afc-exchequer-2"]);
    expect(afcInstallationPreviews(player(["afc-dominion-1", "afc-dominion-2"]), tiles)["afc-dominion-2"]).toBeUndefined();
  });

  // Review of PR 3437: every player update collected the whole territory, with no upgrade open that reads it.
  it("collects the player's land only for an upgrade that reads it", () => {
    let asked = 0;
    const land = (): DomainTileState[] => { asked += 1; return []; };
    afcInstallationPreviews(player(["afc-dominion-1"]), land);
    expect(asked).toBe(1);
    // Installed: nothing at this tier is open any more.
    expect(afcInstallationPreviews(player(["afc-dominion-1", "afc-dominion-2"]), land)["afc-exchequer-2"]).toBeUndefined();
    expect(afcInstallationPreviews(player([]), land)).toEqual({});
    expect(asked).toBe(1);
  });
});
