import type { DomainPlayer } from "@border-empires/game-domain";
import { REGIMENT_TRAIN_MS, type RegimentState } from "@border-empires/shared";
import { describe, expect, it } from "vitest";
import { REGIMENT_REFILL_STEP, refillRegimentAtHome } from "./regiment-refill.js";

const worn = (size: number): RegimentState => ({ id: "a", homeX: 0, homeY: 0, size, status: "STATIONED" });
const house = (manpower: number): DomainPlayer => ({ id: "p", manpower } as DomainPlayer);

describe("a worn regiment at home", () => {
  // Playtest 2026-12-26: "nothing heals; a worn regiment stays worn, and sending it home doesn't fix it".
  it("refills from the pool at the training rate, then stops at full strength", () => {
    const player = house(1_000);
    const regiment = worn(40);
    expect(refillRegimentAtHome(player, regiment, 0)).toBe(0); // starts the clock
    // Half the training time refills half a regiment.
    expect(refillRegimentAtHome(player, regiment, REGIMENT_TRAIN_MS / 2)).toBe(50);
    expect(regiment.size).toBe(90);
    expect(player.manpower).toBe(950);
    expect(refillRegimentAtHome(player, regiment, REGIMENT_TRAIN_MS * 2)).toBe(10);
    expect(regiment).toMatchObject({ size: 100 });
    expect(regiment.refilledAt).toBeUndefined();
  });

  it("reaches full strength from an uneven size", () => {
    // 74.3 went 84.3, 94.3, then 99.9 for good, and never counted as whole.
    const player = house(1_000);
    const regiment = worn(74.3);
    for (let at = 0; at <= REGIMENT_TRAIN_MS; at += 1_000) refillRegimentAtHome(player, regiment, at);
    expect(regiment.size).toBe(100);
    const hair = worn(99.9);
    for (let at = 0; at <= REGIMENT_TRAIN_MS; at += 1_000) refillRegimentAtHome(player, hair, at);
    expect(hair.size).toBe(100);
  });

  it("waits for a whole step, and never takes the pool below zero", () => {
    const player = house(5);
    const regiment = worn(50);
    refillRegimentAtHome(player, regiment, 0);
    expect(refillRegimentAtHome(player, regiment, (REGIMENT_TRAIN_MS * (REGIMENT_REFILL_STEP - 1)) / 100)).toBe(0);
    expect(refillRegimentAtHome(player, regiment, REGIMENT_TRAIN_MS)).toBe(5);
    expect(player.manpower).toBe(0);
    expect(regiment.size).toBe(55);
  });

  it("doesn't refill on the march, training or on a flag", () => {
    const player = house(1_000);
    const marching: RegimentState = { ...worn(50), status: "MARCHING" };
    expect(refillRegimentAtHome(player, marching, 0)).toBe(0);
    expect(refillRegimentAtHome(player, marching, REGIMENT_TRAIN_MS)).toBe(0);
    expect(marching.size).toBe(50);
  });

  it("leaves an AI House's build floor in the pool", () => {
    const player = house(150);
    const regiment = worn(0);
    refillRegimentAtHome(player, regiment, 0, 120);
    expect(refillRegimentAtHome(player, regiment, REGIMENT_TRAIN_MS, 120)).toBe(30);
    expect(player.manpower).toBe(120);
  });
});
