import { afterEach, describe, expect, it } from "vitest";
import type { PlayerSubscriptionSnapshot } from "@border-empires/sim-protocol";
import { InMemoryGatewayCommandStore } from "../command-store/command-store.js";
import { createRealtimeGatewayApp } from "../gateway-app/gateway-app.js";
import { closeSocket, nextNonBootstrapMessage, openSocket } from "../gateway-app/rewrite-stack-test-helpers.js";

type SimulationClient = NonNullable<NonNullable<Parameters<typeof createRealtimeGatewayApp>[0]>["simulationClient"]>;
type SimulationEvent = Parameters<Parameters<SimulationClient["streamEvents"]>[0]>[0];

const TILES = [
  { x: 16, y: 17, terrain: "LAND", ownerId: "newcomer", ownershipState: "SETTLED" },
  { x: 16, y: 18, terrain: "LAND", ownerId: "barbarian-1", ownershipState: "SETTLED" }
];

describe("attack odds in a newcomer's first session", () => {
  const cleanup: Array<() => Promise<void>> = [];
  afterEach(async () => {
    while (cleanup.length) await cleanup.pop()!();
  });

  // Fast playtest run 5 (pt-predator): with Pacification Routines installed minutes earlier, the Assault screen
  // read "Effective 10", 29%, while the fight itself used 20 and 62%. Login subscribes before the House exists, so
  // the cached snapshot had no player for the upgrade to land on.
  it("counts an AFC upgrade installed after joining", async () => {
    let joined = false;
    let emit: (event: SimulationEvent) => void = () => undefined;
    const app = await createRealtimeGatewayApp({
      logger: false,
      port: 0,
      defaultHumanPlayerId: "newcomer",
      commandStore: new InMemoryGatewayCommandStore(),
      simulationClient: {
        preparePlayer: async () => ({ playerId: "newcomer", spawned: false, joined: false }),
        joinSeason: async () => {
          joined = true;
          return { playerId: "newcomer", spawned: true, joined: true };
        },
        submitCommand: async () => undefined,
        subscribePlayer: async () =>
          ({ playerId: "newcomer", tiles: TILES, ...(joined ? { player: { id: "newcomer", techIds: [], domainIds: [] } } : {}) }) as unknown as PlayerSubscriptionSnapshot,
        unsubscribePlayer: async () => undefined,
        getPlayerCombatSummary: async () => undefined,
        getSubscriptionNamespace: async () => "1",
        ping: async () => undefined,
        streamEvents: (listener, options) => {
          emit = listener;
          options?.onConnect?.();
          return () => undefined;
        }
      }
    });
    cleanup.push(() => app.close());
    const socket = await openSocket((await app.start()).wsUrl);
    cleanup.push(() => closeSocket(socket.socket));
    const until = async (type: string): Promise<Record<string, unknown>> => {
      for (;;) {
        const message = (await nextNonBootstrapMessage(socket, type)) as Record<string, unknown>;
        if (message.type === "ERROR") throw new Error(JSON.stringify(message));
        if (message.type === type) return message;
      }
    };
    const attackStrength = async (): Promise<unknown> => {
      socket.socket.send(JSON.stringify({ type: "ATTACK_PREVIEW", fromX: 16, fromY: 17, toX: 16, toY: 18 }));
      return (await until("ATTACK_PREVIEW_RESULT")).atkEff;
    };

    socket.socket.send(JSON.stringify({ type: "AUTH", token: "newcomer" }));
    await until("INIT");
    socket.socket.send(JSON.stringify({ type: "JOIN_SEASON" }));
    await until("JOIN_SEASON_ACK");
    expect(await attackStrength()).toBe(10);

    emit({ eventType: "DOMAIN_UPDATE", commandId: "upgrade-1", playerId: "newcomer", payload: { domainIds: ["afc-vanguard-1"] } });
    await until("DOMAIN_UPDATE");
    expect(await attackStrength()).toBe(20);
  });
});
