// The normal client dev config, with the browser's clock moved by the same
// offset as the servers (clock.cjs). Reload the page after a jump.
import { readFileSync } from "node:fs";
import base from "../../../packages/client/vite.config.ts";

const offsetMs = () => {
  try {
    return Number(readFileSync(process.env.PLAYTEST_CLOCK_FILE, "utf8").trim()) || 0;
  } catch {
    return 0;
  }
};
const script = () => `(() => {
  const offset = ${offsetMs()}, Real = Date, realNow = Real.now.bind(Real);
  window.Date = class extends Real {
    constructor(...args) { if (args.length === 0) super(realNow() + offset); else super(...args); }
    static now() { return realNow() + offset; }
  };
})();`;

export default (env) => {
  const config = typeof base === "function" ? base(env) : base;
  const clock = { name: "playtest-clock", transformIndexHtml: { order: "pre", handler: () => [{ tag: "script", children: script(), injectTo: "head-prepend" }] } };
  return { ...config, plugins: [...(config.plugins ?? []), clock] };
};
