import { describe, expect, it } from "vitest";
import { createWorldLayersService } from "./world-layers-service.js";

const request = (seed: number) => ({ seed, mapStyle: "continents" as const, worldgenVersion: 14 });

describe("world layers service", () => {
  it("builds a world once and serves later requests from the cache", async () => {
    let builds = 0;
    const service = createWorldLayersService(async (r) => `{"seed":${r.seed},"n":${(builds += 1)}}`);
    const [a, b] = await Promise.all([service.get(request(22)), service.get(request(22))]);
    const c = await service.get(request(22));
    expect([a, b, c]).toEqual(Array(3).fill({ status: "ok", json: '{"seed":22,"n":1}' }));
    expect(service.counters()).toMatchObject({ builds: 1, cacheHits: 1, busyRejections: 0 });
  });

  it("refuses a second uncached world inside the cooldown and counts it", async () => {
    let clock = 0;
    const service = createWorldLayersService(async (r) => String(r.seed), { cooldownMs: 10_000, now: () => clock });
    expect(await service.get(request(1))).toEqual({ status: "ok", json: "1" });
    clock = 5_000;
    expect(await service.get(request(2))).toEqual({ status: "busy" });
    expect(service.counters().busyRejections).toBe(1);
    clock = 10_000;
    expect(await service.get(request(2))).toEqual({ status: "ok", json: "2" });
  });

  it("counts requests for a world the gateway is not running", () => {
    const service = createWorldLayersService(async () => "x");
    service.noteWrongSeason();
    expect(service.counters().wrongSeason).toBe(1);
    expect(service.renderPrometheus()).toContain('gateway_world_layers_total{outcome="wrongSeason"} 1');
  });

  it("reports a failed build and lets the next request try again", async () => {
    let clock = 0;
    let fail = true;
    const service = createWorldLayersService(
      async () => {
        if (fail) throw new Error("boom");
        return "ok";
      },
      { cooldownMs: 0, now: () => clock }
    );
    expect(await service.get(request(3))).toEqual({ status: "failed", error: "boom" });
    fail = false;
    clock = 1;
    expect(await service.get(request(3))).toEqual({ status: "ok", json: "ok" });
    expect(service.counters().failures).toBe(1);
  });
});
