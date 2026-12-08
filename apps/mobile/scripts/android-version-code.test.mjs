import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { androidVersionCode, MAX_VERSION_CODE, VERSION_CODE_EPOCH_SECONDS } from "./android-version-code.mjs";

test("version codes grow with build time and stay above the hand-uploaded builds", () => {
  const december = Date.UTC(2026, 11, 8, 12, 0, 0) / 1000;
  const code = androidVersionCode(december);
  assert.equal(code, 491_760);
  assert.ok(androidVersionCode(december + 60) > code);
  assert.equal(androidVersionCode(december + 59), code);
});

test("version codes reject times outside the Play range", () => {
  assert.throws(() => androidVersionCode(VERSION_CODE_EPOCH_SECONDS), /below 5/);
  assert.throws(() => androidVersionCode(1.5), /whole Unix seconds/);
  assert.throws(() => androidVersionCode(VERSION_CODE_EPOCH_SECONDS + (MAX_VERSION_CODE + 1) * 60), /exceeds the Play limit/);
});

test("the command prints the code for the current time", () => {
  const script = fileURLToPath(new URL("./android-version-code.mjs", import.meta.url));
  const before = androidVersionCode(Math.floor(Date.now() / 1000));
  const printed = Number(execFileSync(process.execPath, [script], { encoding: "utf8" }).trim());
  const after = androidVersionCode(Math.floor(Date.now() / 1000));
  assert.ok(printed >= before && printed <= after, `${printed} not in [${before}, ${after}]`);
});
