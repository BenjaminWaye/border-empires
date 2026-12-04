import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import * as multiplexWebSocketModule from "../client-multiplex-websocket/client-multiplex-websocket.js";
import { activeHostedSectorId } from "../client-hosted-sectors/client-hosted-sector-session.js";
import { createClientSocketSetup } from "./client-app-runtime-env.js";
import { Capacitor } from "@capacitor/core";

vi.mock("@capacitor/core", () => ({ Capacitor: { isNativePlatform: vi.fn(() => false) } }));

vi.mock("firebase/app", () => ({
  getApps: vi.fn(() => []),
  initializeApp: vi.fn((config: unknown) => config)
}));
vi.mock("firebase/auth", () => ({
  GoogleAuthProvider: vi.fn(function GoogleAuthProviderMock(this: unknown) {
    return Object.assign(this as object, { setCustomParameters: vi.fn() });
  }),
  OAuthProvider: vi.fn(function OAuthProviderMock(this: unknown) {
    return Object.assign(this as object, { addScope: vi.fn(), setCustomParameters: vi.fn() });
  }),
  initializeAuth: vi.fn(() => ({})),
  indexedDBLocalPersistence: { type: "LOCAL" },
  browserLocalPersistence: { type: "LOCAL" },
  getAuth: vi.fn(() => ({}))
}));

// Both cases below assert the fallback behavior when no baked gateway env
// var is present. Local-dev .env.local files ship those vars set to staging
// (so the dev client can talk to staging by default) which would otherwise
// short-circuit the fallback under test. Save + clear in beforeEach,
// restore in afterEach so the assertions actually exercise the code path
// the test names claim.
const ENV_KEYS_TO_ISOLATE = ["VITE_GATEWAY_WS_URL", "VITE_WS_URL", "VITE_FIREBASE_AUTH_DOMAIN"] as const;

describe("client app runtime env", () => {
  const savedEnv: Record<string, string | undefined> = {};

  beforeEach(() => {
    vi.restoreAllMocks();
    vi.mocked(Capacitor.isNativePlatform).mockReturnValue(false);
    const env = import.meta.env as Record<string, string | undefined>;
    for (const key of ENV_KEYS_TO_ISOLATE) {
      savedEnv[key] = env[key];
      delete env[key];
    }
  });

  afterEach(() => {
    const env = import.meta.env as Record<string, string | undefined>;
    for (const key of ENV_KEYS_TO_ISOLATE) {
      if (savedEnv[key] === undefined) delete env[key];
      else env[key] = savedEnv[key];
    }
  });

  it("initializes native Firebase with persistence and no browser popup/redirect resolver", async () => {
    vi.mocked(Capacitor.isNativePlatform).mockReturnValue(true);
    const { initializeAuth, indexedDBLocalPersistence, browserLocalPersistence } = await import("firebase/auth");
    const { createClientFirebaseSetup } = await import("./client-app-runtime-env.js");
    vi.mocked(initializeAuth).mockClear();
    const setup = createClientFirebaseSetup();
    expect(initializeAuth).toHaveBeenCalledWith(expect.anything(), {
      persistence: [indexedDBLocalPersistence, browserLocalPersistence]
    });
    expect(setup.firebaseAuth).toBe(vi.mocked(initializeAuth).mock.results[0]?.value);
  });

  it.each([undefined, "wss://api-staging.borderempires.com/ws"])("native localhost connects to the remote gateway (%s), without dev cheats", (override) => {
    vi.mocked(Capacitor.isNativePlatform).mockReturnValue(true);
    vi.stubGlobal("window", { location: { hostname: "localhost", protocol: "https:", search: "?backend=legacy" } });
    if (override) (import.meta.env as Record<string, string>).VITE_GATEWAY_WS_URL = override;
    const state = { localhostDevAetherWall: false, bridgeDebugWsUrl: "", bridgeDebugMode: "unknown" };
    vi.spyOn(multiplexWebSocketModule, "createMultiplexWebSocket").mockReturnValue({ close: () => undefined } as never);
    const setup = createClientSocketSetup(state as never);
    expect(setup.wsUrl).toBe(override ?? "wss://api.borderempires.com/ws");
    expect(state.localhostDevAetherWall).toBe(false);
    expect(state.bridgeDebugMode).toBe("rewrite-gateway");
  });

  const hostedWindow = (stash: string | null) => {
    const replaceState = vi.fn();
    vi.stubGlobal("window", {
      location: { hostname: "play.borderempires.com", protocol: "https:", search: "?sector=s-abc" },
      sessionStorage: { getItem: () => stash, setItem: () => undefined, removeItem: () => undefined },
      history: { replaceState }
    });
    return replaceState;
  };

  it("connects only the socket to a hosted sector's server, keeping the main gateway for everything else", () => {
    (import.meta.env as Record<string, string>).VITE_HOSTED_SECTORS = "1";
    try {
      hostedWindow(JSON.stringify({ sectorId: "s-abc", wsUrl: "wss://s-abc.borderempires-sectors.com/ws", ticket: "t", expiresAt: 1 }));
      const state = { localhostDevAetherWall: false, bridgeDebugWsUrl: "", bridgeDebugMode: "unknown" };
      const createMultiplexWebSocket = vi.spyOn(multiplexWebSocketModule, "createMultiplexWebSocket").mockReturnValue({ close: () => undefined, addEventListener: () => undefined } as never);
      const setup = createClientSocketSetup(state as never);
      expect(createMultiplexWebSocket).toHaveBeenCalledWith("wss://s-abc.borderempires-sectors.com/ws");
      expect(setup.wsUrl).toBe("wss://api.borderempires.com/ws");
      expect(activeHostedSectorId()).toBe("s-abc");
    } finally {
      delete (import.meta.env as Record<string, string>).VITE_HOSTED_SECTORS;
    }
  });

  it("falls back to the public sector when ?sector= has no entry ticket behind it, or the feature is off", () => {
    (import.meta.env as Record<string, string>).VITE_HOSTED_SECTORS = "1";
    try {
      const replaceState = hostedWindow(null);
      const createMultiplexWebSocket = vi.spyOn(multiplexWebSocketModule, "createMultiplexWebSocket").mockReturnValue({ close: () => undefined } as never);
      createClientSocketSetup({ localhostDevAetherWall: false, bridgeDebugWsUrl: "", bridgeDebugMode: "unknown" } as never);
      expect(createMultiplexWebSocket).toHaveBeenCalledWith("wss://api.borderempires.com/ws");
      expect(replaceState).toHaveBeenCalledWith(null, "", "/");
      expect(activeHostedSectorId()).toBeUndefined();
    } finally {
      delete (import.meta.env as Record<string, string>).VITE_HOSTED_SECTORS;
    }
    hostedWindow(JSON.stringify({ sectorId: "s-abc", wsUrl: "wss://s-abc.borderempires-sectors.com/ws", ticket: "t", expiresAt: 1 }));
    const createMultiplexWebSocket = vi.spyOn(multiplexWebSocketModule, "createMultiplexWebSocket").mockReturnValue({ close: () => undefined } as never);
    createClientSocketSetup({ localhostDevAetherWall: false, bridgeDebugWsUrl: "", bridgeDebugMode: "unknown" } as never);
    expect(createMultiplexWebSocket).toHaveBeenCalledWith("wss://api.borderempires.com/ws");
    expect(activeHostedSectorId()).toBeUndefined();
  });

  it("defaults localhost websocket traffic to the rewrite gateway host binding", () => {
    vi.stubGlobal("window", {
      location: {
        hostname: "localhost",
        protocol: "http:"
      }
    });

    const state = {
      localhostDevAetherWall: false,
      bridgeDebugWsUrl: "",
      bridgeDebugMode: "unknown"
    };
    const socket = { close: () => undefined };
    const createMultiplexWebSocket = vi.spyOn(
      multiplexWebSocketModule,
      "createMultiplexWebSocket"
    ).mockReturnValue(socket as ReturnType<typeof multiplexWebSocketModule.createMultiplexWebSocket>);

    const setup = createClientSocketSetup(state as never);

    expect(createMultiplexWebSocket).toHaveBeenCalledWith("ws://127.0.0.1:3101/ws");
    expect(setup.wsUrl).toBe("ws://127.0.0.1:3101/ws");
    expect(state.localhostDevAetherWall).toBe(true);
    expect(state.bridgeDebugWsUrl).toBe("ws://127.0.0.1:3101/ws");
    expect(state.bridgeDebugMode).toBe("rewrite-gateway");
  });

  it("defaults staging hostname websocket traffic to the staging gateway even without a baked gateway env var", () => {
    vi.stubGlobal("window", {
      location: {
        hostname: "staging.borderempires.com",
        protocol: "https:"
      }
    });

    const state = {
      localhostDevAetherWall: false,
      bridgeDebugWsUrl: "",
      bridgeDebugMode: "unknown"
    };
    const socket = { close: () => undefined };
    const createMultiplexWebSocket = vi.spyOn(
      multiplexWebSocketModule,
      "createMultiplexWebSocket"
    ).mockReturnValue(socket as ReturnType<typeof multiplexWebSocketModule.createMultiplexWebSocket>);

    const setup = createClientSocketSetup(state as never);

    expect(createMultiplexWebSocket).toHaveBeenCalledWith("wss://api-staging.borderempires.com/ws");
    expect(setup.wsUrl).toBe("wss://api-staging.borderempires.com/ws");
    expect(state.localhostDevAetherWall).toBe(false);
    expect(state.bridgeDebugWsUrl).toBe("wss://api-staging.borderempires.com/ws");
    expect(state.bridgeDebugMode).toBe("rewrite-gateway");
  });

  it("defaults play.borderempires.com websocket traffic to the prod combined gateway when no baked gateway env var is present", () => {
    // Regression: the legacy `border-empires.fly.dev` Fly app was retired and
    // its DNS record stopped resolving. Before this guard, prod clients fell
    // through to the dead legacy URL whenever VITE_GATEWAY_WS_URL was missing
    // from the Vercel build env, hanging every login on "Securing session".
    vi.stubGlobal("window", {
      location: {
        hostname: "play.borderempires.com",
        protocol: "https:"
      }
    });

    const state = {
      localhostDevAetherWall: false,
      bridgeDebugWsUrl: "",
      bridgeDebugMode: "unknown"
    };
    const socket = { close: () => undefined };
    const createMultiplexWebSocket = vi.spyOn(
      multiplexWebSocketModule,
      "createMultiplexWebSocket"
    ).mockReturnValue(socket as ReturnType<typeof multiplexWebSocketModule.createMultiplexWebSocket>);

    const setup = createClientSocketSetup(state as never);

    expect(createMultiplexWebSocket).toHaveBeenCalledWith("wss://api.borderempires.com/ws");
    expect(setup.wsUrl).toBe("wss://api.borderempires.com/ws");
    expect(state.localhostDevAetherWall).toBe(false);
    expect(state.bridgeDebugWsUrl).toBe("wss://api.borderempires.com/ws");
    expect(state.bridgeDebugMode).toBe("rewrite-gateway");
  });

  describe("Firebase authDomain (root cause of the mobile Chrome auth/missing-initial-state error)", () => {
    // border-empires.firebaseapp.com is a different origin than the app
    // (play.borderempires.com / staging.borderempires.com). Google
    // sign-in's OAuth handshake needs sessionStorage on whichever origin
    // serves /__/auth/handler, and mobile browsers increasingly
    // partition/block storage for that kind of third-party context —
    // surfacing as Firebase's raw "auth/missing-initial-state" error.
    // vercel.json proxies /__/auth/* and /__/firebase/* back to
    // firebaseapp.com so defaulting authDomain to the current hostname on
    // deployed hosts makes that handler traffic first-party instead.
    it("defaults authDomain to the current hostname on a deployed host", async () => {
      vi.stubGlobal("window", { location: { hostname: "play.borderempires.com", protocol: "https:" } });
      const { initializeApp } = await import("firebase/app");
      const { createClientFirebaseSetup } = await import("./client-app-runtime-env.js");

      createClientFirebaseSetup();

      expect(initializeApp).toHaveBeenCalledWith(expect.objectContaining({ authDomain: "play.borderempires.com" }));
    });

    it("defaults authDomain to the current hostname on staging too", async () => {
      vi.stubGlobal("window", { location: { hostname: "staging.borderempires.com", protocol: "https:" } });
      const { initializeApp } = await import("firebase/app");
      const { createClientFirebaseSetup } = await import("./client-app-runtime-env.js");

      createClientFirebaseSetup();

      expect(initializeApp).toHaveBeenCalledWith(
        expect.objectContaining({ authDomain: "staging.borderempires.com" })
      );
    });

    it("falls back to the border-empires.firebaseapp.com authDomain on localhost, where vercel.json's proxy does not exist", async () => {
      vi.stubGlobal("window", { location: { hostname: "localhost", protocol: "http:" } });
      const { initializeApp } = await import("firebase/app");
      const { createClientFirebaseSetup } = await import("./client-app-runtime-env.js");

      createClientFirebaseSetup();

      expect(initializeApp).toHaveBeenCalledWith(
        expect.objectContaining({ authDomain: "border-empires.firebaseapp.com" })
      );
    });

    it("falls back to the border-empires.firebaseapp.com authDomain on a Vercel preview host, whose hostname isn't a registered Google OAuth redirect URI", async () => {
      vi.stubGlobal("window", {
        location: { hostname: "border-empires-client-git-some-branch-benjaminwayes-projects.vercel.app", protocol: "https:" }
      });
      const { initializeApp } = await import("firebase/app");
      const { createClientFirebaseSetup } = await import("./client-app-runtime-env.js");

      createClientFirebaseSetup();

      expect(initializeApp).toHaveBeenCalledWith(
        expect.objectContaining({ authDomain: "border-empires.firebaseapp.com" })
      );
    });

    it("respects an explicit VITE_FIREBASE_AUTH_DOMAIN override on a deployed host", async () => {
      const env = import.meta.env as Record<string, string | undefined>;
      env.VITE_FIREBASE_AUTH_DOMAIN = "custom-auth-domain.example.com";
      vi.stubGlobal("window", { location: { hostname: "play.borderempires.com", protocol: "https:" } });
      const { initializeApp } = await import("firebase/app");
      const { createClientFirebaseSetup } = await import("./client-app-runtime-env.js");

      createClientFirebaseSetup();

      expect(initializeApp).toHaveBeenCalledWith(
        expect.objectContaining({ authDomain: "custom-auth-domain.example.com" })
      );
    });
  });
});
