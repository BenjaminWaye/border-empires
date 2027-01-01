import { describe, expect, it } from "vitest";
import { TRAITS } from "../rules/content.js";
import { justOpened, openHouses } from "./start.js";

describe("opening Houses", () => {
  it("opens one more House after every finished contest until all are open", () => {
    expect(openHouses(0)).toHaveLength(3);
    expect(openHouses(1)).toHaveLength(4);
    expect(openHouses(1)).toContain(justOpened(1));
    expect([...openHouses(50)].sort()).toEqual(TRAITS.map((trait) => trait.id).sort());
    expect(justOpened(0)).toBeUndefined();
    expect(justOpened(50)).toBeUndefined();
  });
});
