import { expect, it } from "vitest";
import { TECH_REQUIREMENTS_BY_STRUCTURE } from "@border-empires/shared";
import { firstOpenTech } from "./client-hud-v2-first-open-tech.js";
import { biotaFix } from "./client-hud-v2-town-biota-fix.js";
import { biotaSteps } from "./client-hud-v2-town-biota-steps.js";
import type { TechInfo } from "../client-types.js";

const CENSUS = TECH_REQUIREMENTS_BY_STRUCTURE.VIVARIUM!;
const tech = (id: string, name: string, tier: number, prereqIds: string[]): TechInfo => ({ id, name, tier, prereqIds }) as unknown as TechInfo;
const catalog = [tech(CENSUS, "Census Office", 3, ["corps"]), tech("corps", "Incubation Corps", 2, ["reserve"]), tech("reserve", "Reserve Custody", 1, [])];

it("names the Manifest that can be commissioned now, and how many are left", () => {
  expect(firstOpenTech(CENSUS, [], catalog)).toEqual({ techId: "reserve", techName: "Reserve Custody", of: 3 });
  expect(firstOpenTech(CENSUS, ["reserve"], catalog)).toEqual({ techId: "corps", techName: "Incubation Corps", of: 2 });
  expect(firstOpenTech(CENSUS, ["reserve", "corps", CENSUS], catalog)).toBeUndefined();
});

// Regression (fast playtest run 12, pt-oldphone): the gold button opened a locked page.
it("points the town's biota button at that Manifest, not the locked one", () => {
  const fix = (techIds: string[]) => biotaFix(biotaSteps({ me: "me", tiles: [], techIds, techs: catalog, otherTownsSlots: 0, from: { x: 0, y: 0 } }));
  expect(fix([])).toMatchObject({ label: "Research Reserve Custody (1 of 3)", attrs: 'data-view-tech="reserve"' });
  expect(fix(["reserve", "corps"])).toMatchObject({ label: "Research Census Office", attrs: `data-view-tech="${CENSUS}"` });
});
