import assert from "node:assert/strict";
import { PassThrough } from "node:stream";
import test from "node:test";

import { createPrompter } from "./prompt.mjs";

// A terminal-mode prompter over in-memory streams: readline echoes what is
// typed to the output, as it does in a real terminal.
const fakeTerminal = () => {
  const input = new PassThrough();
  const output = new PassThrough();
  let shown = "";
  output.on("data", (chunk) => {
    shown += chunk.toString();
  });
  const prompter = createPrompter({ input, output, terminal: true });
  return { input, prompter, shown: () => shown };
};

test("a secret answer is returned but never echoed", async () => {
  const { input, prompter, shown } = fakeTerminal();
  const answer = prompter.ask("Meta app secret: ", { secret: true });
  input.write("s3cr3t-value\r");
  assert.equal(await answer, "s3cr3t-value");
  prompter.close();
  assert.match(shown(), /Meta app secret: /);
  assert.doesNotMatch(shown(), /s3cr3t/);
});

test("an ordinary answer is echoed, and echo comes back after a secret", async () => {
  const { input, prompter, shown } = fakeTerminal();
  const hidden = prompter.ask("Secret: ", { secret: true });
  input.write("hidden-one\r");
  await hidden;
  const plain = prompter.ask("Meta app ID: ");
  input.write("12345\r");
  assert.equal(await plain, "12345");
  prompter.close();
  assert.match(shown(), /12345/);
  assert.doesNotMatch(shown(), /hidden-one/);
});
