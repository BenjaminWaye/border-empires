import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { freshStorageScript } from "./browser-storage.mjs";

const here = fileURLToPath(new URL(".", import.meta.url));
const python = (body) => JSON.parse(execFileSync("python3", ["-c", `import json, sys; sys.path.insert(0, ${JSON.stringify(here)}); import next_day; ${body}`], { encoding: "utf8" }));

test("an AI House counts as playing until its latest turn end sleeps past now", () => {
  const ended = (id, until) => `{\\n  playerId: '${id}',\\n  reason: 'idle',\\n  turnMs: 5,\\n  commandCount: 4,\\n  sleepUntilMs: ${until},\\n  sleepingAis: 9\\n} simulation ai turn ended\\n`;
  const log = ended("ai-1", 100) + ended("ai-2", 900) + ended("ai-1", 950) + ended("ai-3", 400);
  assert.deepEqual(python(`print(json.dumps(next_day.awake("${log}", ["ai-1", "ai-2", "ai-3", "ai-4"], 500)))`), ["ai-3", "ai-4"]);
});

test("a day stays short of the 24 hours after which a player stops earning coin", () => {
  assert.ok(python("print(json.dumps(sum(next_day.STEPS_H)))") <= 22);
});

test("a fresh world empties the browser's saved progress once, and a continued one keeps it", () => {
  const storage = () => {
    const kept = new Map([["be-tutorial-guide:pt", "done"]]);
    return { kept, getItem: (key) => kept.get(key) ?? null, setItem: (key, value) => kept.set(key, value), clear: () => kept.clear() };
  };
  const load = (local, world) => new Function("localStorage", "sessionStorage", freshStorageScript(world))(local, storage());
  const local = storage();
  load(local, "");
  assert.equal(local.kept.get("be-tutorial-guide:pt"), "done");
  load(local, "101");
  assert.equal(local.kept.has("be-tutorial-guide:pt"), false);
  local.setItem("be-tutorial-guide:pt", "active");
  load(local, "101");
  assert.equal(local.kept.get("be-tutorial-guide:pt"), "active");
});
