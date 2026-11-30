import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

const clientRoot = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const SKIPPED = new Set(["node_modules", "dist", "dist-native", "android", "ios", ".vite"]);
const SOURCE = /\.(ts|tsx|js|mjs|css|html|json)$/;

const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    if (SKIPPED.has(name)) return [];
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : SOURCE.test(name) ? [path] : [];
  });

describe("fonts", () => {
  it("are never loaded from Google: nothing in the client, its pages or its admin app names a Google Fonts host", () => {
    const offenders = files(clientRoot)
      .filter((path) => !path.endsWith("client-fonts.test.ts"))
      .filter((path) => /fonts\.(googleapis|gstatic)\.com/.test(readFileSync(path, "utf8")));
    expect(offenders).toEqual([]);
  });
});
