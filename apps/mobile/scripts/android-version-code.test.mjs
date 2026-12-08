import { test } from "node:test";
import assert from "node:assert/strict";
import { androidVersionCode, VERSION_CODE_EPOCH_SECONDS } from "./android-version-code.mjs";

test("version codes grow with commit time and stay above the hand-uploaded builds", () => {
  const december = Date.UTC(2026, 11, 8, 12, 0, 0) / 1000;
  const code = androidVersionCode(december);
  assert.equal(code, 491_760);
  assert.ok(code > 4);
  assert.ok(androidVersionCode(december + 60) > code);
  assert.equal(androidVersionCode(december + 59), code);
});

test("version codes reject commit times that would collide with or precede hand uploads", () => {
  assert.throws(() => androidVersionCode(VERSION_CODE_EPOCH_SECONDS), /below 5/);
  assert.throws(() => androidVersionCode(1.5), /whole Unix seconds/);
});
