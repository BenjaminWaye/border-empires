import { describe, expect, it } from "vitest";

import { applySeasonVictorySnapshot, combatResolutionAlert, notifyInsufficientGoldForFrontierAction, pushFeed} from "./client-alerts.js";
import type { ClientState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";

describe("combatResolutionAlert", () => {
  it("uses the actual town name and focus coordinates for town captures", () => {
    const result = combatResolutionAlert(
      {
        attackType: "ATTACK",
        attackerWon: true,
        defenderOwnerId: "enemy",
        target: { x: 18, y: 42 },
        changes: [{ x: 18, y: 42, ownerId: "me", ownershipState: "SETTLED" }]
      },
      {
        targetTileBefore: {
          x: 18,
          y: 42,
          terrain: "LAND",
          ownerId: "enemy",
          ownershipState: "SETTLED",
          town: {
            name: "Aetherwick",
            type: "MARKET",
            baseGoldPerMinute: 2,
            supportCurrent: 0,
            supportMax: 0,
            goldPerMinute: 2,
            cap: 40,
            isFed: true,
            population: 18000,
            maxPopulation: 50000,
            populationTier: "TOWN",
            connectedTownCount: 0,
            connectedTownBonus: 0,
            hasManufactory: false,
            manufactoryActive: false,
            hasIncubationEngine: false,
            incubationEngineActive: false,
          }
        } as Tile,
        originTileBefore: undefined
      },
      {
        playerNameForOwner: (ownerId?: string | null) => (ownerId === "enemy" ? "Enemy Empire" : undefined),
        prettyToken: (value: string) => value,
        resourceLabel: (value: string) => value,
        terrainLabel: (_x: number, _y: number, terrain: Tile["terrain"]) => terrain,
        terrainAt: () => "LAND",
        tiles: new Map(),
        keyFor: (x: number, y: number) => `${x},${y}`
      }
    );

    expect(result.detail).toBe("Aetherwick was conquered from Enemy Empire.");
    expect(result.focusX).toBe(18);
    expect(result.focusY).toBe(42);
    expect(result.actionLabel).toBe("Center");
  });

  it("adds pillaged gold and strategic resources to successful attack details", () => {
    const result = combatResolutionAlert(
      {
        attackType: "ATTACK",
        attackerWon: true,
        defenderOwnerId: "enemy",
        target: { x: 18, y: 42 },
        pillagedGold: 132.5,
        pillagedStrategic: {
          FOOD: 4,
          TITANIUM: 1.5
        }
      },
      {
        targetTileBefore: {
          x: 18,
          y: 42,
          terrain: "LAND",
          ownerId: "enemy",
          ownershipState: "SETTLED",
          town: {
            name: "Aetherwick",
            type: "MARKET",
            baseGoldPerMinute: 2,
            supportCurrent: 0,
            supportMax: 0,
            goldPerMinute: 2,
            cap: 40,
            isFed: true,
            population: 18000,
            maxPopulation: 50000,
            populationTier: "TOWN",
            connectedTownCount: 0,
            connectedTownBonus: 0,
            hasManufactory: false,
            manufactoryActive: false,
            hasIncubationEngine: false,
            incubationEngineActive: false,
          }
        } as Tile,
        originTileBefore: undefined
      },
      {
        playerNameForOwner: (ownerId?: string | null) => (ownerId === "enemy" ? "Enemy Empire" : undefined),
        prettyToken: (value: string) => value,
        resourceLabel: (value: string) => value,
        terrainLabel: (_x: number, _y: number, terrain: Tile["terrain"]) => terrain,
        terrainAt: () => "LAND",
        tiles: new Map(),
        keyFor: (x: number, y: number) => `${x},${y}`
      }
    );

    expect(result.detail).toBe("Aetherwick was conquered from Enemy Empire. Plundered ◉ 132.50, 🍞 4 FOOD, ⛏ 1.50 TITANIUM.");
  });

  it("labels a captured dock tile as 'Dock' rather than the terrain name", () => {
    const result = combatResolutionAlert(
      {
        attackType: "ATTACK",
        attackerWon: true,
        defenderOwnerId: "enemy",
        target: { x: 10, y: 5 },
        changes: [{ x: 10, y: 5, ownerId: "me", ownershipState: "SETTLED" }]
      },
      {
        targetTileBefore: {
          x: 10,
          y: 5,
          terrain: "LAND",
          ownerId: "enemy",
          ownershipState: "SETTLED",
          dockId: "dock-1"
        } as Tile,
        originTileBefore: undefined
      },
      {
        playerNameForOwner: (ownerId?: string | null) => (ownerId === "enemy" ? "Enemy Empire" : undefined),
        prettyToken: (value: string) => value,
        resourceLabel: (value: string) => value,
        terrainLabel: () => "Sand",
        terrainAt: () => "LAND",
        tiles: new Map(),
        keyFor: (x: number, y: number) => `${x},${y}`
      }
    );

    expect(result.detail).toBe("Dock was conquered from Enemy Empire.");
  });

  it("appends manpower lost to the detail text on a costly victory", () => {
    const result = combatResolutionAlert(
      {
        attackType: "ATTACK",
        attackerWon: true,
        defenderOwnerId: "enemy",
        target: { x: 18, y: 42 },
        manpowerDelta: -50
      },
      {
        targetTileBefore: { x: 18, y: 42, terrain: "LAND", ownerId: "enemy", ownershipState: "FRONTIER" } as Tile,
        originTileBefore: undefined
      },
      {
        playerNameForOwner: (ownerId?: string | null) => (ownerId === "enemy" ? "Enemy Empire" : undefined),
        prettyToken: (value: string) => value,
        resourceLabel: (value: string) => value,
        terrainLabel: (_x: number, _y: number, terrain: Tile["terrain"]) => terrain,
        terrainAt: () => "LAND",
        tiles: new Map(),
        keyFor: (x: number, y: number) => `${x},${y}`
      }
    );

    expect(result.detail).toBe("LAND (18, 42) was conquered from Enemy Empire. Lost 50 manpower.");
    expect(result.manpowerLoss).toBe(50);
  });

  // Playtest 2026-12: taking a rival's AFC read "Tundra (7, 3) was conquered", as if it were bare ground.
  it("names a conquered AFC", () => {
    const result = combatResolutionAlert(
      { attackType: "ATTACK", attackerWon: true, defenderOwnerId: "enemy", target: { x: 7, y: 3 } },
      {
        targetTileBefore: { x: 7, y: 3, terrain: "LAND", ownerId: "enemy", ownershipState: "SETTLED", afc: { ownerId: "enemy", status: "active" } } as Tile,
        originTileBefore: undefined
      },
      {
        playerNameForOwner: () => "Enemy Empire", prettyToken: (value: string) => value, resourceLabel: (value: string) => value,
        terrainLabel: () => "TUNDRA", terrainAt: () => "LAND", tiles: new Map(), keyFor: (x: number, y: number) => `${x},${y}`
      }
    );
    expect(result.detail).toBe("Automated Fabrication Complex (7, 3) was conquered from Enemy Empire.");
  });

  it("includes the tile coordinates alongside the terrain label when there's no town, dock, or resource on it", () => {
    const result = combatResolutionAlert(
      {
        attackType: "ATTACK",
        attackerWon: true,
        defenderOwnerId: "enemy",
        target: { x: 7, y: 3 }
      },
      {
        targetTileBefore: { x: 7, y: 3, terrain: "LAND", ownerId: "enemy", ownershipState: "FRONTIER" } as Tile,
        originTileBefore: undefined
      },
      {
        playerNameForOwner: (ownerId?: string | null) => (ownerId === "enemy" ? "Enemy Empire" : undefined),
        prettyToken: (value: string) => value.charAt(0) + value.slice(1).toLowerCase(),
        resourceLabel: (value: string) => value,
        terrainLabel: () => "TUNDRA",
        terrainAt: () => "LAND",
        tiles: new Map(),
        keyFor: (x: number, y: number) => `${x},${y}`
      }
    );

    expect(result.detail).toBe("Tundra (7, 3) was conquered from Enemy Empire.");
    expect(result.focusX).toBe(7);
    expect(result.focusY).toBe(3);
    expect(result.actionLabel).toBe("Center");
  });

  // Regression (first-15 round 2): a failed attack cost the launch tile with no reason given.
  it("says a beaten-back attack lost its launch tile, and why", () => {
    const result = combatResolutionAlert(
      { attackType: "ATTACK", attackerWon: false, defenderOwnerId: "enemy", origin: { x: 556, y: 302 }, target: { x: 557, y: 302 }, changes: [{ x: 556, y: 302, ownerId: "enemy" }], manpowerDelta: -60 },
      { targetTileBefore: { x: 557, y: 302, terrain: "LAND", ownerId: "enemy", ownershipState: "SETTLED" } as Tile, originTileBefore: undefined },
      {
        playerNameForOwner: (ownerId?: string | null) => (ownerId === "enemy" ? "Enemy Empire" : undefined),
        prettyToken: (value: string) => value, resourceLabel: (value: string) => value,
        terrainLabel: (_x: number, _y: number, terrain: Tile["terrain"]) => terrain, terrainAt: () => "LAND",
        tiles: new Map(), keyFor: (x: number, y: number) => `${x},${y}`
      }
    );
    expect(result.detail).toBe("Attack on Enemy Empire was beaten back and we lost our launch tile (556, 302): a failed attack loses it unless a fort holds it. Lost 60 manpower.");
  });

  it("appends manpower lost to the detail text when an attack is beaten back", () => {
    const result = combatResolutionAlert(
      {
        attackType: "ATTACK",
        attackerWon: false,
        defenderOwnerId: "enemy",
        target: { x: 18, y: 42 },
        manpowerDelta: -30
      },
      {
        targetTileBefore: { x: 18, y: 42, terrain: "LAND", ownerId: "enemy", ownershipState: "FRONTIER" } as Tile,
        originTileBefore: undefined
      },
      {
        playerNameForOwner: (ownerId?: string | null) => (ownerId === "enemy" ? "Enemy Empire" : undefined),
        prettyToken: (value: string) => value,
        resourceLabel: (value: string) => value,
        terrainLabel: (_x: number, _y: number, terrain: Tile["terrain"]) => terrain,
        terrainAt: () => "LAND",
        tiles: new Map(),
        keyFor: (x: number, y: number) => `${x},${y}`
      }
    );

    expect(result.detail).toBe("Attack on Enemy Empire was beaten back. Lost 30 manpower.");
    expect(result.manpowerLoss).toBe(30);
  });
});

describe("feed attention state", () => {
  it("tracks unread noteworthy history without requiring another nav icon", () => {
    const state = {
      feed: [],
      activePanel: null,
      feedUnreadCount: 0,
      feedAttentionUntil: 0
    };

    pushFeed(state, "Research completed: Coinage.", "tech", "success");

    expect(state.feedUnreadCount).toBe(1);
    expect(state.feedAttentionUntil).toBeGreaterThan(Date.now());
  });

  it("does not track unread history when the desktop feed panel is open", () => {
    const state = {
      feed: [],
      activePanel: "feed" as const,
      feedUnreadCount: 0,
      feedAttentionUntil: 0
    };

    pushFeed(state, "Research completed: Masonry.", "tech", "success");

    expect(state.feedUnreadCount).toBe(0);
    expect(state.feedAttentionUntil).toBe(0);
  });

  it("does not write insufficient gold action feedback into the activity feed", () => {
    const state = {
      gold: 10,
      captureAlert: undefined as ClientState["captureAlert"],
      feed: [],
      activePanel: null,
      feedUnreadCount: 0,
      feedAttentionUntil: 0
    };

    notifyInsufficientGoldForFrontierAction(state, "attack");

    expect(state.captureAlert?.title).toBe("Insufficient coin");
    expect(state.feed).toEqual([]);
  });
});

describe("applySeasonVictorySnapshot", () => {
  const baseState = () => ({
    seasonVictory: [] as ClientState["seasonVictory"],
    seasonWinner: undefined as ClientState["seasonWinner"],
    seasonStats: undefined as ClientState["seasonStats"],
    seasonScoreHistory: [] as ClientState["seasonScoreHistory"],
    victoryHoldAlert: undefined as ClientState["victoryHoldAlert"],
    victoryHoldAlertCollapsed: false,
    acknowledgedVictoryHoldAlertKeys: new Set<string>()
  });

  it("carries the winner's persisted misc stats into state.seasonStats — e.g. on a reconnect INIT, which never sends a separate GLOBAL_STATUS_UPDATE", () => {
    const state = baseState();

    applySeasonVictorySnapshot(
      state,
      undefined,
      {
        playerId: "p1",
        playerName: "Empire One",
        crownedAt: Date.now(),
        objectiveId: "TOWN_CONTROL",
        objectiveName: "Town Control",
        seasonStats: { longestRoad: { tileCount: 12 } }
      },
      "p1"
    );

    expect(state.seasonWinner?.playerId).toBe("p1");
    expect(state.seasonStats).toEqual({ longestRoad: { tileCount: 12 } });
  });

  it("carries the winner's persisted score history into state.seasonScoreHistory — same reconnect-INIT reasoning as seasonStats", () => {
    const state = baseState();
    const scoreHistory = [{ playerId: "p1", playerName: "Empire One", points: [{ t: 0, score: 1 }, { t: 1, score: 2 }] }];

    applySeasonVictorySnapshot(
      state,
      undefined,
      {
        playerId: "p1",
        playerName: "Empire One",
        crownedAt: Date.now(),
        objectiveId: "TOWN_CONTROL",
        objectiveName: "Town Control",
        scoreHistory
      },
      "p1"
    );

    expect(state.seasonScoreHistory).toEqual(scoreHistory);
  });

  it("keeps a previously-set seasonStats when a later snapshot's winner doesn't carry one", () => {
    const state = baseState();
    state.seasonStats = { longestRoad: { tileCount: 12 } };

    applySeasonVictorySnapshot(
      state,
      [],
      {
        playerId: "p1",
        playerName: "Empire One",
        crownedAt: Date.now(),
        objectiveId: "TOWN_CONTROL",
        objectiveName: "Town Control"
      },
      "p1"
    );

    expect(state.seasonStats).toEqual({ longestRoad: { tileCount: 12 } });
  });
});
