import { fileURLToPath } from "node:url";
import { execSync } from "node:child_process";
import { defineConfig } from "vite";

const manualChunkFor = (id: string): string | undefined => {
  if (id.includes("/firebase/") || id.includes("/@firebase/")) {
    return "firebase";
  }

  if (id.includes("/packages/shared/dist/")) {
    return "shared-game";
  }

  return undefined;
};

const resolveBuildVersion = (): string => {
  const envSha = process.env.VERCEL_GIT_COMMIT_SHA || process.env.GIT_COMMIT_SHA;
  if (envSha) return envSha.slice(0, 8);
  try {
    const sha = execSync("git rev-parse --short=8 HEAD", { stdio: ["ignore", "pipe", "ignore"] }).toString().trim();
    const dirty = execSync("git status --porcelain", { stdio: ["ignore", "pipe", "ignore"] }).toString().trim().length > 0;
    return dirty ? `${sha}-dirty` : sha;
  } catch {
    return `dev-${new Date().toISOString().slice(0, 16).replace(/[-:T]/g, "")}`;
  }
};

export default defineConfig(({ mode }) => ({
  plugins: mode === "native" ? [{
    name: "native-entry",
    transformIndexHtml: {
      order: "pre" as const,
      handler: (html: string) => html
        .replace("/src/main.ts", "/src/client-native/client-native-entry.ts")
        .replace("<head>", '<head><meta name="be-native-bundle" content="true">')
    }
  }] : [],
  build: {
    outDir: mode === "native" ? "dist-native" : "dist",
    rollupOptions: {
      // admin.html is a separate, tiny entry (admin-app/) so /admin never loads the game client.
      input: {
        main: fileURLToPath(new URL("./index.html", import.meta.url)),
        deletion: fileURLToPath(new URL("./delete-account.html", import.meta.url)),
        house: fileURLToPath(new URL("./house.html", import.meta.url)),
        // The desktop/native app's browser sign-in hand-off (client-native-signin/).
        nativeSignin: fileURLToPath(new URL("./native-signin.html", import.meta.url)),
        ...(mode !== "native" ? { admin: fileURLToPath(new URL("./admin.html", import.meta.url)) } : {})
      },
      output: {
        manualChunks: manualChunkFor
      }
    }
  },
  define: {
    __APP_VERSION__: JSON.stringify(resolveBuildVersion()),
    // Shared package dist files reference Node's `process.env` directly.
    // Replace with a subset so browser builds don't throw.
    "process.env": JSON.stringify({
      EMPIRE_INTEGRITY_ENABLED: process.env.EMPIRE_INTEGRITY_ENABLED ?? "true",
      // Must match the server's WORLD_WIDTH/WORLD_HEIGHT (undefined -> default size).
      WORLD_WIDTH: process.env.WORLD_WIDTH,
      WORLD_HEIGHT: process.env.WORLD_HEIGHT
    })
  },
  test: {
    // Node >=22 exposes an experimental global `localStorage`/`sessionStorage`
    // (enabled by default, backed by --localstorage-file) that shadows the
    // happy-dom polyfill these `@vitest-environment happy-dom` test files rely
    // on. Node's built-in stub is missing `.clear()` when no file path is
    // configured, so `window.localStorage.clear()` throws. Disable it in the
    // test worker so happy-dom's own Storage implementation wins.
    poolOptions: {
      forks: {
        execArgv: ["--no-experimental-webstorage"]
      },
      threads: {
        execArgv: ["--no-experimental-webstorage"]
      }
    }
  }
}));
