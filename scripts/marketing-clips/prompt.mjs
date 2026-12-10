// Terminal prompts for clips:auth. A secret answer is not echoed, so a pasted
// app secret or token never shows on screen or in terminal scrollback.
import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";

export const createPrompter = ({ input = process.stdin, output = process.stdout, terminal = Boolean(input.isTTY) } = {}) => {
  let muted = false;
  // Readline echoes typed characters through this sink; while a secret is
  // asked, the sink drops them.
  const sink = new Writable({
    write(chunk, encoding, callback) {
      if (!muted) output.write(chunk, encoding);
      callback();
    }
  });
  const rl = createInterface({ input, output: sink, terminal });
  const ask = async (question, { secret = false } = {}) => {
    output.write(question);
    muted = secret;
    try {
      return (await rl.question("")).trim();
    } finally {
      if (secret) {
        muted = false;
        // The Enter key's newline was dropped with the rest of the echo.
        output.write(" (hidden)\n");
      }
    }
  };
  return { ask, close: () => rl.close() };
};
