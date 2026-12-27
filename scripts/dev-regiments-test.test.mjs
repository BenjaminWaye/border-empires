import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), "dev-regiments-test.sh");

// A second world started from the same worktree deleted the first one's save, and both then wrote to one file (2026-12-27).
test("a world on shifted ports leaves the main world's save alone", () => {
  const root = mkdtempSync(path.join(tmpdir(), "regiments-test-"));
  try {
    for (const dir of ["scripts", "bin", ".local-data"]) mkdirSync(path.join(root, dir));
    copyFileSync(script, path.join(root, "scripts", "dev-regiments-test.sh"));
    // Every port is free, and nothing is really built or started.
    for (const name of ["lsof", "pnpm"]) {
      writeFileSync(path.join(root, "bin", name), "#!/bin/sh\nexit 1\n");
      chmodSync(path.join(root, "bin", name), 0o755);
    }
    const mainSave = path.join(root, ".local-data", "border-empires-regiments-test.db");
    const run = (offset) => {
      const { SQLITE_PATH: _path, REGIMENTS_TEST_AI_RIVAL: _rival, ...env } = process.env;
      return spawnSync("bash", [path.join(root, "scripts", "dev-regiments-test.sh")], {
        env: { ...env, PATH: `${path.join(root, "bin")}:${process.env.PATH}`, REGIMENTS_TEST_PORT_OFFSET: offset },
        encoding: "utf8"
      });
    };
    writeFileSync(mainSave, "save");
    assert.match(run("300").stdout, /border-empires-regiments-test-300\.db/);
    assert.ok(existsSync(mainSave));
    // The main world still starts afresh, on its own save.
    assert.match(run("0").stdout, /border-empires-regiments-test\.db/);
    assert.ok(!existsSync(mainSave));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
