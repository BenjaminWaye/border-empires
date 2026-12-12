// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const rendererLog = vi.hoisted(() => ({ renders: 0, contextLost: 0, disposed: 0 }));

vi.mock("three", async (importOriginal) => {
  const actual = await importOriginal<typeof import("three")>();
  class FakeRenderer {
    domElement = document.createElement("canvas");
    setPixelRatio(): void {}
    setSize(): void {}
    render(): void {
      rendererLog.renders += 1;
    }
    forceContextLoss(): void {
      rendererLog.contextLost += 1;
    }
    dispose(): void {
      rendererLog.disposed += 1;
    }
  }
  return { ...actual, WebGLRenderer: FakeRenderer };
});

vi.mock("../client-map-3d-atmosphere.js", () => ({
  createBuildingEnvironmentTexture: () => ({ dispose: () => undefined })
}));

const { mountShopStage } = await import("./client-cosmetic-shop-stage.js");

const flush = async (): Promise<void> => {
  await Promise.resolve();
  await Promise.resolve();
};

const setReducedMotion = (reduce: boolean): void => {
  window.matchMedia = ((query: string) => ({ matches: reduce && query.includes("reduce") })) as unknown as typeof window.matchMedia;
};

describe("shop stage", () => {
  beforeEach(() => {
    rendererLog.renders = 0;
    rendererLog.contextLost = 0;
    rendererLog.disposed = 0;
    document.body.innerHTML = "";
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("releases its GL context when disposed, so reopening the shop cannot starve the map", async () => {
    setReducedMotion(false);
    vi.stubGlobal("requestAnimationFrame", () => 1);
    const slot = document.createElement("figure");
    document.body.append(slot);
    const stage = mountShopStage(slot, async () => ({ tick: () => undefined, dispose: () => undefined }));
    await flush();
    expect(slot.classList.contains("is-live")).toBe(true);
    stage.dispose();
    expect(rendererLog.contextLost).toBe(1);
    expect(rendererLog.disposed).toBe(1);
    expect(slot.querySelector("canvas")).toBeNull();
  });

  it("draws one still frame and does not animate under reduced motion", async () => {
    setReducedMotion(true);
    const raf = vi.fn(() => 1);
    vi.stubGlobal("requestAnimationFrame", raf);
    const tick = vi.fn();
    const slot = document.createElement("figure");
    document.body.append(slot);
    const stage = mountShopStage(slot, async () => ({ tick, dispose: () => undefined }));
    await flush();
    expect(rendererLog.renders).toBe(1);
    expect(tick).not.toHaveBeenCalled();
    expect(raf).not.toHaveBeenCalled();
    stage.dispose();
  });
});
