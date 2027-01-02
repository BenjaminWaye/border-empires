import { REGIMENTS_MESSAGE_TYPE } from "@border-empires/shared";
import { applyRegimentsMessage, resetClientRegiments } from "../client-regiments/client-regiments-state.js";
import { discoveryTipDef } from "./client-discovery-tips.js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  DISCOVERY_TIPS,
  discoveryTipIdForNewlySeenTile,
  dismissActiveDiscoveryTip,
  enqueueDiscoveryTipForNewlySeenTile,
  getDiscoveryTipTarget,
  type DiscoveryTipId
} from "./client-discovery-tips.js";

const stubWindowStorage = (): Map<string, string> => {
  const storage = new Map<string, string>();
  vi.stubGlobal("window", {
    localStorage: {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
      removeItem: (key: string) => storage.delete(key)
    }
  });
  return storage;
};

describe("discoveryTipIdForNewlySeenTile", () => {
  it("returns TOWN for any tile with a town, regardless of resource or dock", () => {
    expect(discoveryTipIdForNewlySeenTile({ town: { name: "X" } as never, resource: "TITANIUM", dockId: "dock-1" })).toBe("TOWN");
  });

  it("returns DOCK for a tile with a dockId but no town", () => {
    expect(discoveryTipIdForNewlySeenTile({ dockId: "dock-1" })).toBe("DOCK");
  });

  it("returns DOCK over resource", () => {
    expect(discoveryTipIdForNewlySeenTile({ dockId: "dock-1", resource: "TITANIUM" })).toBe("DOCK");
  });

  it("returns BARBARIAN for a tile with barbarian owner", () => {
    expect(discoveryTipIdForNewlySeenTile({ ownerId: "barbarian" })).toBe("BARBARIAN");
  });

  it("returns BARBARIAN for barbarian-1 prefix", () => {
    expect(discoveryTipIdForNewlySeenTile({ ownerId: "barbarian-1" })).toBe("BARBARIAN");
  });

  it("returns BARBARIAN over resource but under town", () => {
    expect(discoveryTipIdForNewlySeenTile({ ownerId: "barbarian", resource: "TITANIUM" })).toBe("BARBARIAN");
    expect(discoveryTipIdForNewlySeenTile({ town: { name: "X" } as never, ownerId: "barbarian" })).toBe("TOWN");
  });

  it("maps FARM and FISH to FOOD", () => {
    expect(discoveryTipIdForNewlySeenTile({ resource: "FARM" })).toBe("FOOD");
    expect(discoveryTipIdForNewlySeenTile({ resource: "FISH" })).toBe("FOOD");
  });

  it("maps TITANIUM to TITANIUM, GEMS to CRYSTAL, UMBRITE to UMBRITE", () => {
    expect(discoveryTipIdForNewlySeenTile({ resource: "TITANIUM" })).toBe("TITANIUM");
    expect(discoveryTipIdForNewlySeenTile({ resource: "GEMS" })).toBe("CRYSTAL");
    expect(discoveryTipIdForNewlySeenTile({ resource: "UMBRITE" })).toBe("UMBRITE");
  });

  it("returns undefined for a plain tile with no town or resource", () => {
    expect(discoveryTipIdForNewlySeenTile({})).toBeUndefined();
  });

  it("returns WAYSTATION for a tile with a waystation", () => {
    expect(discoveryTipIdForNewlySeenTile({ waystation: { activated: false } as never })).toBe("WAYSTATION");
  });

  it("returns WAYSTATION over barbarian/resource, but under town and dock", () => {
    expect(
      discoveryTipIdForNewlySeenTile({
        waystation: { activated: false } as never,
        ownerId: "barbarian",
        resource: "TITANIUM"
      })
    ).toBe("WAYSTATION");
    expect(
      discoveryTipIdForNewlySeenTile({
        waystation: { activated: false } as never,
        town: { name: "X" } as never
      })
    ).toBe("TOWN");
    expect(
      discoveryTipIdForNewlySeenTile({
        waystation: { activated: false } as never,
        dockId: "dock-1"
      })
    ).toBe("DOCK");
  });

  it("returns the wonder type for a tile with a natural wonder", () => {
    expect(discoveryTipIdForNewlySeenTile({ naturalWonder: { type: "WARPRESS" } as never })).toBe("WARPRESS");
  });

  it("returns the wonder over town, dock, barbarian, and resource", () => {
    expect(
      discoveryTipIdForNewlySeenTile({
        naturalWonder: { type: "WARPRESS" } as never,
        town: { name: "X" } as never,
        dockId: "dock-1",
        ownerId: "barbarian",
        resource: "TITANIUM"
      })
    ).toBe("WARPRESS");
  });

  it("has a def for every DiscoveryTipId, including all 9 natural wonders", () => {
    const ids: DiscoveryTipId[] = [
      "TOWN",
      "DOCK",
      "BARBARIAN",
      "FOOD",
      "TITANIUM",
      "CRYSTAL",
      "UMBRITE",
      "FOUNDRY_HEART",
      "DEEPWATER_ENGINE",
      "CONSCRIPTION_ENGINE",
      "WARPRESS",
      "BASTION_FRAME",
      "CALCULATING_ENGINE",
      "QUICKFORGE",
      "WATCHTOWER_ENGINE",
      "CARTOGRAPHERS_LENS",
      "WAYSTATION"
    ];
    for (const id of ids) expect(DISCOVERY_TIPS[id].id).toBe(id);
  });

  it("gives each natural wonder tip unique, non-empty title and body text", () => {
    const wonderIds: DiscoveryTipId[] = [
      "FOUNDRY_HEART",
      "DEEPWATER_ENGINE",
      "CONSCRIPTION_ENGINE",
      "WARPRESS",
      "BASTION_FRAME",
      "CALCULATING_ENGINE",
      "QUICKFORGE",
      "WATCHTOWER_ENGINE",
      "CARTOGRAPHERS_LENS"
    ];
    const titles = wonderIds.map((id) => DISCOVERY_TIPS[id].title);
    const bodies = wonderIds.map((id) => DISCOVERY_TIPS[id].body);
    for (const title of titles) expect(title.length).toBeGreaterThan(0);
    for (const body of bodies) expect(body.length).toBeGreaterThan(0);
    expect(new Set(titles).size).toBe(wonderIds.length);
    expect(new Set(bodies).size).toBe(wonderIds.length);
  });
});

describe("enqueueDiscoveryTipForNewlySeenTile / dismissActiveDiscoveryTip", () => {
  beforeEach(() => {
    vi.unstubAllGlobals();
    stubWindowStorage();
  });

  it("enqueues a tip for a newly-seen town tile", () => {
    const queue: DiscoveryTipId[] = [];
    const enqueued = enqueueDiscoveryTipForNewlySeenTile(queue, { x: 3, y: 4, town: { name: "X" } as never }, "a@example.com");
    expect(enqueued).toBe(true);
    expect(queue).toEqual(["TOWN"]);
  });

  it("enqueues a tip for a newly-seen dock tile", () => {
    const queue: DiscoveryTipId[] = [];
    const enqueued = enqueueDiscoveryTipForNewlySeenTile(queue, { x: 3, y: 4, dockId: "dock-1" }, "a@example.com");
    expect(enqueued).toBe(true);
    expect(queue).toEqual(["DOCK"]);
  });

  it("enqueues a tip for a newly-seen natural wonder tile", () => {
    const queue: DiscoveryTipId[] = [];
    const enqueued = enqueueDiscoveryTipForNewlySeenTile(queue, { x: 3, y: 4, naturalWonder: { type: "QUICKFORGE" } as never }, "a@example.com");
    expect(enqueued).toBe(true);
    expect(queue).toEqual(["QUICKFORGE"]);
  });

  it("enqueues a tip for a newly-seen barbarian tile", () => {
    const queue: DiscoveryTipId[] = [];
    const enqueued = enqueueDiscoveryTipForNewlySeenTile(queue, { x: 3, y: 4, ownerId: "barbarian-1" }, "a@example.com");
    expect(enqueued).toBe(true);
    expect(queue).toEqual(["BARBARIAN"]);
  });

  it("barbarian does not trigger for non-barbarian ownerId", () => {
    const queue: DiscoveryTipId[] = [];
    const enqueued = enqueueDiscoveryTipForNewlySeenTile(queue, { x: 3, y: 4, ownerId: "player-1" }, "a@example.com");
    expect(enqueued).toBe(false);
    expect(queue).toEqual([]);
  });

  it("records the tile a newly-seen tip is about and clears it on dismiss", () => {
    const queue: DiscoveryTipId[] = [];
    enqueueDiscoveryTipForNewlySeenTile(queue, { x: 12, y: 34, town: { name: "X" } as never }, "a@example.com");
    expect(getDiscoveryTipTarget("TOWN")).toEqual({ x: 12, y: 34 });

    dismissActiveDiscoveryTip(queue, "a@example.com");
    expect(getDiscoveryTipTarget("TOWN")).toBeUndefined();
  });

  it("does not enqueue twice in the same session", () => {
    const queue: DiscoveryTipId[] = [];
    enqueueDiscoveryTipForNewlySeenTile(queue, { x: 3, y: 4, town: { name: "X" } as never }, "a@example.com");
    const secondEnqueued = enqueueDiscoveryTipForNewlySeenTile(queue, { x: 3, y: 4, town: { name: "Y" } as never }, "a@example.com");
    expect(secondEnqueued).toBe(false);
    expect(queue).toEqual(["TOWN"]);
  });

  it("does not enqueue a tip already dismissed and persisted", () => {
    const queue: DiscoveryTipId[] = ["TOWN"];
    dismissActiveDiscoveryTip(queue, "a@example.com");
    expect(queue).toEqual([]);

    const enqueued = enqueueDiscoveryTipForNewlySeenTile(queue, { x: 3, y: 4, town: { name: "Z" } as never }, "a@example.com");
    expect(enqueued).toBe(false);
    expect(queue).toEqual([]);
  });

  it("scopes dismissal per account", () => {
    const queue: DiscoveryTipId[] = ["TOWN"];
    dismissActiveDiscoveryTip(queue, "a@example.com");

    const queueForB: DiscoveryTipId[] = [];
    const enqueued = enqueueDiscoveryTipForNewlySeenTile(queueForB, { x: 3, y: 4, town: { name: "Z" } as never }, "b@example.com");
    expect(enqueued).toBe(true);
    expect(queueForB).toEqual(["TOWN"]);
  });

  it("returns false and does not enqueue for a tile with no town/resource/barbarian", () => {
    const queue: DiscoveryTipId[] = [];
    expect(enqueueDiscoveryTipForNewlySeenTile(queue, { x: 3, y: 4 }, "a@example.com")).toBe(false);
    expect(queue).toEqual([]);
  });

  it("re-enqueues a dismissed tip once its 30-day/season TTL has decayed", () => {
    const queue: DiscoveryTipId[] = ["TOWN"];
    dismissActiveDiscoveryTip(queue, "a@example.com");

    const realNow = Date.now;
    Date.now = () => realNow() + 31 * 24 * 60 * 60 * 1000;
    try {
      const enqueued = enqueueDiscoveryTipForNewlySeenTile(queue, { x: 3, y: 4, town: { name: "Z" } as never }, "a@example.com");
      expect(enqueued).toBe(true);
      expect(queue).toEqual(["TOWN"]);
    } finally {
      Date.now = realNow;
    }
  });

  it("dismissing with mute=true suppresses every future discovery tip for the account", () => {
    const queue: DiscoveryTipId[] = ["TOWN"];
    dismissActiveDiscoveryTip(queue, "a@example.com", true);

    const resourceQueue: DiscoveryTipId[] = [];
    const enqueued = enqueueDiscoveryTipForNewlySeenTile(resourceQueue, { x: 3, y: 4, resource: "GEMS" }, "a@example.com");
    expect(enqueued).toBe(false);
    expect(resourceQueue).toEqual([]);
  });

  it("mute is scoped per account, like individual dismissals", () => {
    const queue: DiscoveryTipId[] = ["TOWN"];
    dismissActiveDiscoveryTip(queue, "a@example.com", true);

    const queueForB: DiscoveryTipId[] = [];
    const enqueued = enqueueDiscoveryTipForNewlySeenTile(queueForB, { x: 3, y: 4, resource: "GEMS" }, "b@example.com");
    expect(enqueued).toBe(true);
    expect(queueForB).toEqual(["CRYSTAL"]);
  });
});

it("hides installation benefits for versioned relics and never promises a depleted reserve", () => {
  const live = discoveryTipIdForNewlySeenTile({ naturalWonder: { type: "WARPRESS", relicVersion: 1, remainingUses: 100 } });
  expect(live).toBe("RELIC_WARPRESS");
  expect(DISCOVERY_TIPS[live!].title).toContain("Combat-Suit Factory");
  // The benefit stays hidden until the relic is garrisoned and activated.
  expect(DISCOVERY_TIPS[live!].body).not.toContain("100 attack");
  expect(DISCOVERY_TIPS[live!].body).toContain("Garrison the site to activate it.");
  expect(discoveryTipIdForNewlySeenTile({ naturalWonder: { type: "WARPRESS", relicVersion: 1, remainingUses: 0 } })).toBe("DEPLETED_RELIC");
  expect(discoveryTipIdForNewlySeenTile({ naturalWonder: { type: "WARPRESS" } })).toBe("WARPRESS");
});

describe("reach explanation", () => {
  it("stays short and states the garrison exceptions", () => {
    const body = DISCOVERY_TIPS.OUT_OF_REACH_EXPAND.body;
    expect(body.split(/\s+/).length).toBeLessThan(45);
    expect(body).toContain("A garrisoned Town, Dock or Relay Beacon extends your reach");
    expect(body).not.toContain("can't Garrison");
  });
});

// Playtest 2026-11-12: the first sighting of anyone's land, a far-off town
// included, greeted a diplomacy-minded player with "You've found an enemy!".
describe("First Contact tip", () => {
  it("doesn't call a House you've just spotted an enemy, and points at Diplomacy as well as mustering", () => {
    const { body } = DISCOVERY_TIPS.ENEMY_EMPIRE;
    expect(body.toLowerCase()).not.toContain("enemy");
    expect(body).toContain("Diplomacy");
    expect(body).toContain("Muster");
  });
});

// Playtest 2026-11-18: "Waystation Discovered" popped up after "Waystation Activated".
describe("Waystation discovery tip order", () => {
  it("offers no Discovered tip for a Waystation first seen already activated", () => {
    expect(discoveryTipIdForNewlySeenTile({ waystation: { activated: false } as never })).toBe("WAYSTATION");
    expect(discoveryTipIdForNewlySeenTile({ waystation: { activated: true } as never })).toBeUndefined();
  });
});

// Six-player playtest 2026-12-29 (pt-techtree): the tip said the flag gathers manpower, its sheet that it takes none.
describe("the first flag's tip", () => {
  it("says to call or train regiments when flags hold only those", () => {
    expect(discoveryTipDef("FIRST_MUSTER").body).toContain("gathers");
    applyRegimentsMessage({ type: REGIMENTS_MESSAGE_TYPE, enabled: true, serverNow: 0, regiments: [] });
    expect(discoveryTipDef("FIRST_MUSTER").body).toContain("regiments");
    resetClientRegiments();
  });
});
