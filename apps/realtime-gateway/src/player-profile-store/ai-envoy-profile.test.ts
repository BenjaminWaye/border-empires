import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";
import { AI_ENVOY_MAX_SHOWN } from "@border-empires/shared";

import { SqliteGatewayPlayerProfileStore } from "../sqlite-player-profile-store.js";
import { InMemoryGatewayPlayerProfileStore, type GatewayPlayerProfileStore } from "./player-profile-store.js";

type DatabaseSyncCtor = new (path: string) => { exec(sql: string): void; close(): void };
const { DatabaseSync } = createRequire(import.meta.url)("node:sqlite") as { DatabaseSync: DatabaseSyncCtor };

const sqliteStore = async (): Promise<GatewayPlayerProfileStore> => {
  const store = new SqliteGatewayPlayerProfileStore(new DatabaseSync(":memory:") as ConstructorParameters<typeof SqliteGatewayPlayerProfileStore>[0]);
  await store.applySchema();
  return store;
};

describe.each([
  ["in-memory", async (): Promise<GatewayPlayerProfileStore> => new InMemoryGatewayPlayerProfileStore()],
  ["sqlite", sqliteStore]
])("recordAiEnvoyShown (%s)", (_name, create) => {
  it("records envoys per season and keeps them through the profile's other writes", async () => {
    const store = await create();
    await store.recordAiEnvoyShown("p1", "ai-1", "s1");
    await store.recordAiEnvoyShown("p1", "ai-2", "s1");
    await store.setHintState("p1", { hintsMuted: true });
    await store.setActivitySeen("p1", 5, "s1");
    await store.setProfile("p1", "Nauticus", "#123456");
    expect(await store.get("p1")).toMatchObject({ aiEnvoyShownIds: ["ai-1", "ai-2"], aiEnvoyShownSeasonId: "s1" });
    const next = await store.recordAiEnvoyShown("p1", "ai-3", "s2");
    expect(next.profile).toMatchObject({ aiEnvoyShownIds: ["ai-3"], aiEnvoyShownSeasonId: "s2" });
  });

  it("is bounded per player, reporting what the cap dropped", async () => {
    const store = await create();
    let evicted = 0;
    for (let index = 0; index <= AI_ENVOY_MAX_SHOWN; index += 1) evicted += (await store.recordAiEnvoyShown("p1", `ai-${index}`, "s1")).evicted;
    expect(evicted).toBe(1);
    expect((await store.get("p1"))?.aiEnvoyShownIds).toHaveLength(AI_ENVOY_MAX_SHOWN);
  });
});
