// Terminal prompts for clips:auth. A secret answer is not echoed, so a pasted
// app secret or token never shows on screen or in terminal scrollback.
import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";

export const createPrompter = ({ input = process.stdin, output = process.stdout, terminal = Boolean(input.isTTY) } = {}) => {
  let muted = false;
  // Readline draws the prompt and echoes typed characters through this sink;
  // while a secret is asked, the sink drops them.
  const sink = new Writable({
    write(chunk, encoding, callback) {
      if (!muted) output.write(chunk, encoding);
      callback();
    }
  });
  // Readline wraps long lines by the terminal's width: lend it the real one.
  Object.defineProperty(sink, "columns", { get: () => output.columns });
  sink.isTTY = output.isTTY;
  const rl = createInterface({ input, output: sink, terminal });
  const ask = async (question, { secret = false } = {}) => {
    // The question stays readline's own prompt, so its redraws keep the label;
    // readline writes it at once, so muting after the call hides only the answer.
    const answer = rl.question(question);
    muted = secret;
    try {
      return (await answer).trim();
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
