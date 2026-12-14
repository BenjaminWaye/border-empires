import { dioramaMassifAt } from "./diorama-massif.js";
import { describe, expect, it } from "vitest";
import { DIORAMA_SEA_LEVEL, dioramaHeightAt } from "./diorama-height.js";
import { dioramaBuildings, DIORAMA_SLICE_SIZE, dioramaOwnershipAt, dioramaSliceRowsForTest, dioramaTileKindAt } from "./diorama-slice-map.js";

describe("diorama slice map", () => {
  it("is a full 20x20 grid", () => {
    const rows = dioramaSliceRowsForTest();
    expect(rows).toHaveLength(DIORAMA_SLICE_SIZE);
    for (const row of rows) expect(row).toHaveLength(DIORAMA_SLICE_SIZE);
  });

  it("never marks sea or mountain as owned", () => {
    for (let z = 0; z < DIORAMA_SLICE_SIZE; z += 1) {
      for (let x = 0; x < DIORAMA_SLICE_SIZE; x += 1) {
        const kind = dioramaTileKindAt(x, z);
        if (kind === "SEA" || kind === "MOUNTAIN") expect(dioramaOwnershipAt(x, z).state).toBe(0);
      }
    }
  });

  it("puts every building on owned land", () => {
    for (const building of dioramaBuildings()) {
      expect(dioramaTileKindAt(building.x, building.z)).not.toBe("SEA");
      expect(dioramaOwnershipAt(building.x, building.z).owner).toBe(building.owner);
    }
  });
});

describe("diorama height", () => {
  it("keeps the ground level under every building footprint", () => {
    for (const building of dioramaBuildings()) {
      const cx = building.x + 0.5;
      const cz = building.z + 0.5;
      const centre = dioramaHeightAt(cx, cz);
      expect(centre).toBeGreaterThan(DIORAMA_SEA_LEVEL);
      for (let i = 0; i < 16; i += 1) {
        const angle = (i / 16) * Math.PI * 2;
        const r = building.footprintRadius * 0.98;
        expect(Math.abs(dioramaHeightAt(cx + Math.cos(angle) * r, cz + Math.sin(angle) * r) - centre)).toBeLessThan(1e-6);
      }
    }
  });

  it("puts open sea below sea level and inland grass above it", () => {
    expect(dioramaHeightAt(18.5, 12.5)).toBeLessThan(DIORAMA_SEA_LEVEL - 0.3);
    expect(dioramaHeightAt(6.5, 9.5)).toBeGreaterThan(DIORAMA_SEA_LEVEL);
  });

  it("raises the mountain massif well above the plain", () => {
    expect(dioramaMassifAt(2.5, 1.5).rise).toBeGreaterThan(1);
    // The ground under it only forms a pedestal; the rock is its own mesh.
    expect(dioramaHeightAt(2.5, 1.5)).toBeGreaterThan(0.3);
  });

  it("has no tile-sized steps on open grass", () => {
    let worst = 0;
    for (let x = 4; x < 10; x += 0.05) worst = Math.max(worst, Math.abs(dioramaHeightAt(x + 0.05, 10.3) - dioramaHeightAt(x, 10.3)));
    expect(worst).toBeLessThan(0.03);
  });
});
