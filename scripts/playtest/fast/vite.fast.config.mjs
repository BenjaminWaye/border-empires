// The normal client dev config, with the browser's clock moved by the same
// offset as the servers (clock.cjs). Reload the page after a jump.
import { readFileSync } from "node:fs";
import { connect, createServer } from "node:net";
import { freshStorageScript } from "./browser-storage.mjs";
import base from "../../../packages/client/vite.config.ts";

const offsetMs = () => {
  try {
    return Number(readFileSync(process.env.PLAYTEST_CLOCK_FILE, "utf8").trim()) || 0;
  } catch {
    return 0;
  }
};
const worldId = () => {
  try {
    return readFileSync(process.env.PLAYTEST_WORLD_FILE, "utf8").trim();
  } catch {
    return "";
  }
};
// One port per persona, all serving this client: browsers keep storage per port, so nobody sees another's tips,
// explored map or settings. brief.py names each persona's port.
const personaPorts = (process.env.PLAYTEST_PERSONA_PORTS ?? "").split(" ").filter(Boolean).map(Number);
const forwardPersonaPorts = (server) => {
  for (const port of personaPorts) {
    createServer((socket) => {
      const upstream = connect(server.config.server.port, "127.0.0.1");
      const close = () => { socket.destroy(); upstream.destroy(); };
      socket.on("error", close).on("close", close).pipe(upstream);
      upstream.on("error", close).on("close", close).pipe(socket);
    }).listen(port, "127.0.0.1");
  }
};
const script = () => `${freshStorageScript(worldId())}
(() => {
  const offset = ${offsetMs()}, Real = Date, realNow = Real.now.bind(Real);
  window.Date = class extends Real {
    constructor(...args) { if (args.length === 0) super(realNow() + offset); else super(...args); }
    static now() { return realNow() + offset; }
  };
  localStorage.setItem("be-ambient-audio-muted", "1"); // owner rule: playtests are silent
})();`;

export default (env) => {
  const config = typeof base === "function" ? base(env) : base;
  const clock = { name: "playtest-clock", configureServer: forwardPersonaPorts, transformIndexHtml: { order: "pre", handler: () => [{ tag: "script", children: script(), injectTo: "head-prepend" }] } };
  // No socket to the page: when the busy test computer drops it, Vite reloads the page in the middle of a session.
  // `hmr: false` alone keeps the socket, and with it that reload.
  return { ...config, server: { ...config.server, hmr: false, ws: false }, plugins: [...(config.plugins ?? []), clock] };
};
