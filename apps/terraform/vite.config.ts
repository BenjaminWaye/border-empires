import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

const at = (path: string): string => fileURLToPath(new URL(path, import.meta.url));

export default defineConfig({
  base: "./",
  resolve: {
    alias: [
      { find: /^@client\/(.*)$/, replacement: `${at("../../packages/client/src")}/$1` },
      { find: "@border-empires/shared", replacement: at("../../packages/shared/src/index.ts") }
    ]
  },
  build: { target: "es2022", chunkSizeWarningLimit: 2500 }
});
