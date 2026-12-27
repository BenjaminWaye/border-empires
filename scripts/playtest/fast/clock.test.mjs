import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const clock = fileURLToPath(new URL("./clock.cjs", import.meta.url));
const run = async (body) => {
  const file = join(mkdtempSync(join(tmpdir(), "playtest-clock-")), "clock");
  const program = `import { writeFileSync } from "node:fs"; import { Worker } from "node:worker_threads"; const DAY = 86_400_000; const jump = (ms) => writeFileSync(process.env.PLAYTEST_CLOCK_FILE, String(ms)); ${body}`;
  const { stdout } = await promisify(execFile)(process.execPath, ["--input-type=module", "-e", program], { env: { ...process.env, PLAYTEST_CLOCK_FILE: file, NODE_OPTIONS: `--require=${clock}` } });
  return JSON.parse(stdout);
};

test("a jump moves the clock, fires game-length timers in order and leaves cancelled and later ones alone", async () => {
  const out = await run(`const start = Date.now(); const fired = [];
    setTimeout(() => fired.push("second"), 7_200_000); setTimeout(() => fired.push("first"), 3_600_000); setTimeout(() => fired.push("later"), 3 * DAY).unref();
    clearTimeout(setTimeout(() => fired.push("cancelled"), 3_600_000)); clearTimeout(+setTimeout(() => fired.push("cancelled by id"), 3_600_000)); jump(DAY);
    setTimeout(() => console.log(JSON.stringify({ moved: Date.now() - start, made: new Date().getTime() - start, parsed: new Date(5).getTime(), fired })), 1_500);`);
  assert.ok(out.moved >= 86_400_000 && out.moved < 86_410_000);
  assert.ok(out.made >= 86_400_000);
  assert.equal(out.parsed, 5);
  assert.deepEqual(out.fired, ["first", "second"]);
});

test("worker threads jump too, even with their own execArgv, and the clock never goes back", async () => {
  const out = await run(`const start = Date.now(); jump(DAY); 
    const w = new Worker('setTimeout(() => require("node:worker_threads").parentPort.postMessage(Date.now()), 1500)', { eval: true, execArgv: [] });
    w.once("message", (at) => { jump(0); setTimeout(() => console.log(JSON.stringify({ worker: at - start, main: Date.now() - start })), 1_200); });`);
  assert.ok(out.worker >= 86_400_000);
  assert.ok(out.main >= 86_400_000);
});
