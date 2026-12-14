import { describe, expect, it } from "vitest";
import techTree from "../../data/tech-tree.json" with { type: "json" };

const techById = (id: string) => techTree.techs.find((tech) => tech.id === id);

describe("Manpower tier 5 dossier prereqs", () => {
  it("gates the Population Registry Dossier on Census Office", () => {
    expect(techById("census-records")?.name).toBe("Census Office");
    expect(techById("demographic-registry")?.prereqIds).toEqual(["census-records"]);
  });

  it("gates the Titanium Levy Dossier on Neural Assembly Core", () => {
    expect(techById("global-trade-networks")?.name).toBe("Neural Assembly Core");
    expect(techById("grand-levy-doctrine")?.prereqIds).toEqual(["global-trade-networks"]);
  });
});
