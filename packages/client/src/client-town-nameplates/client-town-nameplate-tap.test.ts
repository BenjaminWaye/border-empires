// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import { createInitialState } from "../client-state/client-state.js";
import { townAtPlate } from "./client-town-nameplate-tap.js";

const plate = (key: string, rect: DOMRect): void => {
  const root = document.createElement("div");
  root.dataset.townPlateKey = key;
  const body = document.createElement("span");
  body.className = "town-plate-body";
  body.getBoundingClientRect = () => rect;
  root.append(body);
  document.body.append(root);
};

afterEach(() => document.body.replaceChildren());

// Regression (fast playtest runs 5 and 6, three testers): tapping a town's name opened the forest or sea behind it.
describe("a tap on a town's name plate", () => {
  it("means the town, on the plate and nowhere else", () => {
    plate("12,34", new DOMRect(100, 50, 80, 24));
    const state = createInitialState();
    expect(townAtPlate(state, document, 140, 60)).toEqual({ wx: 12, wy: 34 });
    expect(townAtPlate(state, document, 140, 80)).toBeUndefined();
  });

  it("means the ground while a tile is being picked", () => {
    plate("12,34", new DOMRect(100, 50, 80, 24));
    const state = createInitialState();
    state.scoutDronePicking.active = true;
    expect(townAtPlate(state, document, 140, 60)).toBeUndefined();
  });

  it("means the ground under a plate that stepped aside for a guide mark", () => {
    plate("12,34", new DOMRect(100, 50, 80, 24));
    document.querySelector("[data-town-plate-key]")?.classList.add("town-plate-aside");
    expect(townAtPlate(createInitialState(), document, 140, 60)).toBeUndefined();
  });
});
