// First-15 playtest round 3 (pt-craftseeker): "Kettleettlerun" (a middle repeating the start) and
// "Willowmerrycorner Mill" (a start word reused as the middle: three words glued) read as generator stutters.
import { describe, expect, it } from "vitest";
import { assignMissingTownNames, generatedIslandName } from "./town-names.js";

const DOUBLED = /([a-z]{3,})\1/i;
// Start words some culture also lists as a middle ("Merry" / "merry"): never glued in after another word.
const GLUED_START_WORD = /[a-z](merry)/;

describe("generated names never double a fragment", () => {
  it("town names", () => {
    const towns = Array.from({ length: 4_000 }, (_, i) => ({ townId: `t${i}`, tileKey: `${i % 200},${Math.floor(i / 200)}` as `${number},${number}`, name: undefined as string | undefined }));
    const islands = new Map(towns.map((town, i) => [town.tileKey, i % 64]));
    for (const seed of [1, 7, 1234, 98765]) {
      const batch = towns.map((town) => ({ ...town }));
      assignMissingTownNames(batch, islands, seed);
      for (const town of batch) {
        expect(town.name, town.name).not.toMatch(DOUBLED);
        expect(town.name, town.name).not.toMatch(GLUED_START_WORD);
      }
    }
  });

  it("island names", () => {
    for (let i = 0; i < 2_000; i += 1) {
      const name = generatedIslandName(i * 31, `island-${i}`, 40 + (i % 400));
      expect(name, name).not.toMatch(DOUBLED);
    }
  });
});
