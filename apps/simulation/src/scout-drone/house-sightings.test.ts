import { describe, expect, it } from "vitest";
import type { DomainPlayer, DomainTileState } from "@border-empires/game-domain";
import { AI_ENVOY_MAX_SHOWN } from "@border-empires/shared";
import { aiScoutRoutes } from "./ai-scout-flights.js";
import { createHouseSightings } from "./house-sightings.js";

const setup = (options: { visibleTo?: string[]; subscribed?: boolean; landedAt?: number; bases?: Record<string, [number, number]> } = {}) => {
  const me = { id: "me", isAi: false, allies: new Set(["friend"]) } as unknown as DomainPlayer;
  const others = ["human-2", "friend", "ai-1", "barbarian-1"].map((id) => ({ id, isAi: id.startsWith("ai-"), allies: new Set<string>() }) as unknown as DomainPlayer);
  const tiles = new Map([["5,5", { x: 5, y: 5, terrain: "LAND", ownerId: "me" } as DomainTileState], ["6,5", { x: 6, y: 5, terrain: "LAND", ownerId: "ai-1" } as DomainTileState]]);
  for (const [ownerId, [x, y]] of Object.entries(options.bases ?? {})) tiles.set(`${x},${y}`, { x, y, terrain: "LAND", ownerId, afc: { ownerId, status: "active", ...(options.landedAt === undefined || ownerId !== "me" ? {} : { landedAt: options.landedAt }) } } as unknown as DomainTileState);
  const messages: Array<Record<string, unknown>> = [];
  const sightings = createHouseSightings({
    tiles: () => tiles,
    players: () => new Map([me, ...others].map((player) => [player.id, player])),
    afcTileKeys: (id) => (options.bases?.[id] ? [options.bases[id].join(",")] : []),
    now: () => 10_000,
    isVisible: (id) => options.visibleTo?.includes(id) ?? false,
    emitPlayerMessage: (_command, payload) => messages.push(payload),
    isPlayerSubscribed: () => options.subscribed ?? true
  });
  return { sightings, me, others, messages };
};

describe("house sightings", () => {
  it("counts nothing before the first tick, so Houses already in sight send no cards", () => {
    const { sightings, me } = setup();
    sightings.onTileSighted("ai-1", "5,5");
    expect(me.seenByHouseIds).toBeUndefined();
    sightings.arm();
    sightings.onTileSighted("ai-1", "5,5");
    expect(me.seenByHouseIds).toEqual(["ai-1"]);
  });

  it("treats human and AI Houses alike, once each; not allies, the Insurgents or you", () => {
    const { sightings, me, messages } = setup();
    sightings.arm();
    for (const viewer of ["human-2", "ai-1", "human-2", "friend", "barbarian-1", "me"]) sightings.onTileSighted(viewer, "5,5");
    expect(me.seenByHouseIds).toEqual(["human-2", "ai-1"]);
    expect(messages).toEqual([{ type: "HOUSES_SAW_YOU", houseIds: ["human-2"] }, { type: "HOUSES_SAW_YOU", houseIds: ["human-2", "ai-1"] }]);
  });

  it("says which way each House's base lies, and nothing for one without a base", () => {
    const { sightings, messages } = setup({ bases: { me: [100, 100], "ai-1": [140, 60] } });
    sightings.arm();
    sightings.onTileSighted("ai-1", "5,5");
    sightings.onTileSighted("human-2", "5,5");
    expect(messages.at(-1)).toEqual({ type: "HOUSES_SAW_YOU", houseIds: ["ai-1", "human-2"], directions: { "ai-1": "northeast" } });
  });

  // Fast playtest run 15, pt-predator: a rival 26 tiles off, and no House ever called.
  it("a landing is seen by every House near it, and always by the nearest", () => {
    const near = setup({ landedAt: 10_000, bases: { me: [100, 100], "ai-1": [130, 80], "human-2": [100, 120], friend: [90, 100] } });
    near.sightings.arm();
    near.sightings.onTileOwned("me", "100,100");
    expect(near.me.seenByHouseIds).toEqual(["human-2", "ai-1"]);
    const far = setup({ landedAt: 10_000, bases: { me: [100, 100], "ai-1": [160, 100], "human-2": [100, 180] } });
    far.sightings.arm();
    far.sightings.onTileOwned("me", "100,100");
    expect(far.me.seenByHouseIds).toEqual(["ai-1"]);
    expect(far.messages.at(-1)).toMatchObject({ directions: { "ai-1": "east" } });
  });

  it("taking a base that landed long ago is no landing", () => {
    const { sightings, me } = setup({ landedAt: 1, bases: { me: [100, 100], "ai-1": [120, 100] } });
    sightings.arm();
    sightings.onTileOwned("me", "100,100");
    expect(me.seenByHouseIds).toBeUndefined();
  });

  it("notes a House already watching ground the player just took", () => {
    const { sightings, me } = setup({ visibleTo: ["ai-1", "me"] });
    sightings.arm();
    sightings.onTileOwned("me", "5,5");
    expect(me.seenByHouseIds).toEqual(["ai-1"]);
  });

  it("a House knocked off the planet since sends no envoy until it lands again", () => {
    const { sightings, me, others, messages } = setup();
    me.seenByHouseIds = ["ai-1", "gone"];
    const ai = others.find((player) => player.id === "ai-1")!;
    ai.knockOut = { at: 1 } as NonNullable<DomainPlayer["knockOut"]>;
    sightings.sendTo("me");
    expect(messages).toEqual([]);
    delete ai.knockOut;
    sightings.sendTo("me");
    expect(messages).toEqual([{ type: "HOUSES_SAW_YOU", houseIds: ["ai-1"] }]);
  });

  it("keeps an offline player's sighting without a message, and is bounded", () => {
    const { sightings, me, messages } = setup({ subscribed: false });
    sightings.arm();
    sightings.onTileSighted("ai-1", "5,5");
    expect(me.seenByHouseIds).toEqual(["ai-1"]);
    expect(messages).toEqual([]);
    me.seenByHouseIds = Array.from({ length: AI_ENVOY_MAX_SHOWN }, (_, i) => `h-${i}`);
    sightings.onTileSighted("ai-1", "5,5");
    expect(me.seenByHouseIds).toHaveLength(AI_ENVOY_MAX_SHOWN);
  });
});

describe("AI scout routes", () => {
  const deps = (explored: (x: number, y: number) => boolean) => ({ worldWidth: 200, worldHeight: 200, tiles: () => new Map<string, DomainTileState>(), isExplored: (_id: string, x: number, y: number) => explored(x, y) });

  it("heads for the side with unexplored ground", () => {
    const [best] = aiScoutRoutes("ai-1", { x: 100, y: 100 }, 0, deps((x) => x < 110));
    expect(best!.every((stop) => stop.x > 100)).toBe(true);
  });

  it("keeps watch in a new direction each turn once everything is explored", () => {
    const first = (turn: number) => JSON.stringify(aiScoutRoutes("ai-1", { x: 100, y: 100 }, turn, deps(() => true))[0]);
    expect(new Set([0, 1, 2, 3, 4].map(first)).size).toBe(5);
  });
});
