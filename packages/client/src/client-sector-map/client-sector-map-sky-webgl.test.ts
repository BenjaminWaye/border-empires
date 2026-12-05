// @vitest-environment happy-dom
// Review 2026-12-05: every open of the in-game Sector Map left two WebGL contexts alive (a probe and the
// sky's renderer, which three's dispose() does not release). Browsers keep about 16, and the oldest lost
// would be the game's own 3D map.
import { afterEach, describe, expect, it, vi } from "vitest";

const renderers: Array<{ dispose: ReturnType<typeof vi.fn>; forceContextLoss: ReturnType<typeof vi.fn> }> = [];
vi.mock("three", async (importOriginal) => {
  const actual = await importOriginal<typeof import("three")>();
  class FakeRenderer {
    dispose = vi.fn();
    forceContextLoss = vi.fn();
    constructor() {
      renderers.push(this);
    }
    setPixelRatio(): void {}
    getSize(target: { set: (x: number, y: number) => void }): void { target.set(0, 0); }
    setSize(): void {}
    render(): void {}
  }
  return { ...actual, WebGLRenderer: FakeRenderer };
});

const { createSectorMapSky3d } = await import("./client-sector-map-sky-3d.js");

afterEach(() => {
  vi.restoreAllMocks();
});

describe("the 3D sky's WebGL contexts", () => {
  it("asks once per page whether WebGL starts, gives the probe's context back, and releases the renderer's on dispose", () => {
    const loseContext = vi.fn();
    const getContext = vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(((kind: string) =>
      kind === "webgl2" ? { getExtension: () => ({ loseContext }) } : null) as unknown as HTMLCanvasElement["getContext"]);
    const first = createSectorMapSky3d(document.createElement("canvas"));
    const second = createSectorMapSky3d(document.createElement("canvas"));
    expect(first).toBeDefined();
    expect(second).toBeDefined();
    expect(getContext.mock.calls.filter((call) => (call as unknown[])[0] === "webgl2")).toHaveLength(1);
    expect(loseContext).toHaveBeenCalledTimes(1);
    first!.dispose();
    second!.dispose();
    expect(renderers).toHaveLength(2);
    for (const renderer of renderers) {
      expect(renderer.dispose).toHaveBeenCalled();
      expect(renderer.forceContextLoss).toHaveBeenCalled();
    }
  });
});
