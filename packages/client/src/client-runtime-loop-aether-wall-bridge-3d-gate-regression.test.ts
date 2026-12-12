import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { describe, expect, it } from "vitest";

// Regression guard: the 2D-canvas aether-wall-edge and aether-bridge-lane
// draws in client-runtime-loop.ts used to run unconditionally every frame,
// gated only internally on secondary details (pylon/anchor glyphs) via
// isTrue3DRendererActive(). That left the flat 2D lane/edge itself drawn on
// top of the true-3D renderer's own native pylon overlays, so a bridge/wall
// effect appeared to "stay" visible in 3D mode even after it ended, because
// the 2D draw call kept repainting it on a canvas the 3D renderer doesn't
// manage. Both draws must be skipped entirely when the true-3D renderer is
// active, matching the drawMusterSupplyLines2D gating right above them.
const clientSource = (filename: string): string => {
  const here = dirname(fileURLToPath(import.meta.url));
  return readFileSync(resolve(here, filename), "utf8");
};

// Brace-depth walk from the nearest preceding `if (!isTrue3DRendererActive())`
// guard line down to the line where that guard's own block closes. Returns
// the line index the guard block closes on, or -1 if none precedes.
const findEnclosingGuardCloseLine = (lines: string[], targetLineIndex: number): number => {
  let guardLine = -1;
  for (let i = targetLineIndex; i >= 0; i -= 1) {
    if (lines[i]!.includes("if (!isTrue3DRendererActive())")) {
      guardLine = i;
      break;
    }
  }
  if (guardLine === -1) return -1;

  let depth = 0;
  for (let i = guardLine; i < lines.length; i += 1) {
    for (const ch of lines[i]!) {
      if (ch === "{") depth += 1;
      else if (ch === "}") depth -= 1;
    }
    if (i > guardLine && depth <= 0) return i;
  }
  return -1;
};

describe("2D aether wall/bridge renderer-parity gate regression guard", () => {
  // The wall/bridge draws moved into the 2D field-fx pass (client-runtime-loop-2d-fx-pass.ts);
  // the guard now applies to the one call site that runs that pass.
  it("keeps the aether wall edge and aether bridge lane draws inside an isTrue3DRendererActive() guard block", () => {
    const loopLines = clientSource("./client-runtime-loop.ts").split("\n");
    const passSource = clientSource("./client-runtime-loop-2d-fx-pass.ts");
    expect(passSource).toContain("state.activeAetherWalls.filter");
    expect(passSource).toContain("state.activeAetherBridges.filter");
    expect(loopSourceHasNoDirectAetherDraws(loopLines)).toBe(true);

    const callLines = loopLines.map((line, index) => ({ line, index })).filter(({ line }) => /\bdrawFieldFx2D\(\{/.test(line));
    expect(callLines.length).toBe(1);
    const { line, index } = callLines[0]!;
    const guardedInline = line.includes("if (!isTrue3DRendererActive()) drawFieldFx2D(");
    expect(guardedInline || findEnclosingGuardCloseLine(loopLines, index) > index).toBe(true);
  });
});

const loopSourceHasNoDirectAetherDraws = (lines: string[]): boolean =>
  !lines.some((line) => line.includes("state.activeAetherWalls.filter") || line.includes("state.activeAetherBridges.filter"));
