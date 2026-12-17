// Worker thread: builds one season's map layers (about three seconds of CPU)
// off the gateway's main event loop.
//   main → worker: { id, request: WorldLayersRequest }
//   worker → main: { id, json } | { id, error }
import { parentPort } from "node:worker_threads";
import { buildWorldLayers, type WorldLayersRequest } from "./world-layers.js";

if (!parentPort) throw new Error("world-layers-worker must run inside a Worker thread");

parentPort.on("message", (msg: unknown) => {
  if (!msg || typeof msg !== "object") return;
  const message = msg as { id?: unknown; request?: WorldLayersRequest };
  if (typeof message.id !== "number" || !message.request) return;
  try {
    parentPort!.postMessage({ id: message.id, json: JSON.stringify(buildWorldLayers(message.request)) });
  } catch (err) {
    parentPort!.postMessage({ id: message.id, error: err instanceof Error ? err.message : String(err) });
  }
});
