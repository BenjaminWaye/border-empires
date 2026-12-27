import { expect, it } from "vitest";
import { PROJECTS, WONDERS } from "../rules/content.js";
import { PLACES } from "../rules/places.js";
import { LEGACIES } from "../rules/visions.js";
import { SCENES } from "../view/sceneArt.js";

it("has a picture for every place and every legacy", () => {
  for (const { id } of PLACES) expect(Object.keys(SCENES)).toContain(`place-${id}`);
  for (const { id } of LEGACIES) expect(Object.keys(SCENES)).toContain(`legacy-${id}`);
});
it("never shares a name between a wonder and a project", () => {
  const names = [...PROJECTS, ...WONDERS].flatMap(({ id, name }) => [id, name]);
  expect(new Set(names).size).toBe(names.length);
});
