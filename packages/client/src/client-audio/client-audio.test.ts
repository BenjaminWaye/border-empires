import { afterEach, describe, expect, it, vi } from "vitest";
import {
  getAmbientAudioVolume,
  isAmbientAudioMuted,
  setAmbientAudioMuted,
  setAmbientAudioVolume,
  startAmbientAudio
} from "./client-audio.js";

const stubWindowWithoutAudioContext = (): Map<string, string> => {
  const storage = new Map<string, string>();
  vi.stubGlobal("window", {
    localStorage: {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
      removeItem: (key: string) => storage.delete(key)
    },
    addEventListener: () => undefined,
    removeEventListener: () => undefined
  });
  vi.stubGlobal("document", { addEventListener: () => undefined, hidden: false });
  return storage;
};

/** A fake HTMLAudioElement good enough to drive playTrack/attemptPlay: records play() calls, lets the test control whether play() resolves or rejects, and dispatches "ended"/"error"/"playing" listeners registered via addEventListener. */
class FakeAudio {
  src = "";
  volume = 1;
  playCount = 0;
  nextPlayResult: "resolve" | "reject" = "resolve";
  private listeners = new Map<string, Array<() => void>>();

  addEventListener(type: string, listener: () => void): void {
    const list = this.listeners.get(type) ?? [];
    list.push(listener);
    this.listeners.set(type, list);
  }

  removeEventListener(): void {
    // Not exercised by these tests — the module never removes audio-element listeners.
  }

  play(): Promise<void> {
    this.playCount += 1;
    this.paused = false;
    return this.nextPlayResult === "resolve" ? Promise.resolve() : Promise.reject(new Error("NotAllowedError"));
  }

  pause(): void {
    this.paused = true;
  }

  paused = false;

  dispatch(type: string): void {
    for (const listener of this.listeners.get(type) ?? []) listener();
  }
}

/** Stubs window/document with real (capturing) event listener maps so armRetryOnNextInteraction's pointerdown/keydown listeners can be inspected and fired from tests, and stubs the global Audio constructor to hand back a shared FakeAudio instance. */
const stubWindowWithFakeAudio = (): { storage: Map<string, string>; fakeAudio: FakeAudio; fireWindowEvent: (type: string) => void } => {
  const storage = new Map<string, string>();
  const windowListeners = new Map<string, Array<() => void>>();
  const fakeAudio = new FakeAudio();

  vi.stubGlobal("window", {
    localStorage: {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
      removeItem: (key: string) => storage.delete(key)
    },
    addEventListener: (type: string, listener: () => void) => {
      const list = windowListeners.get(type) ?? [];
      list.push(listener);
      windowListeners.set(type, list);
    },
    removeEventListener: (type: string, listener: () => void) => {
      const list = windowListeners.get(type) ?? [];
      windowListeners.set(
        type,
        list.filter((entry) => entry !== listener)
      );
    }
  });
  vi.stubGlobal("document", { addEventListener: () => undefined, hidden: false });
  vi.stubGlobal(
    "Audio",
    class {
      constructor() {
        return fakeAudio as unknown as HTMLAudioElement;
      }
    }
  );

  const fireWindowEvent = (type: string): void => {
    for (const listener of [...(windowListeners.get(type) ?? [])]) listener();
  };

  return { storage, fakeAudio, fireWindowEvent };
};

/** Like stubWindowWithFakeAudio, but the stubbed Audio constructor hands back a fresh FakeAudio per call — needed to tell the music-bed element apart from the location-theme (sfx) element. */
const stubWindowWithFakeAudioPerInstance = (): { storage: Map<string, string>; audios: FakeAudio[] } => {
  const storage = new Map<string, string>();
  const audios: FakeAudio[] = [];

  vi.stubGlobal("window", {
    localStorage: {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
      removeItem: (key: string) => storage.delete(key)
    },
    addEventListener: () => undefined,
    removeEventListener: () => undefined
  });
  vi.stubGlobal("document", { addEventListener: () => undefined, hidden: false });
  vi.stubGlobal(
    "Audio",
    class {
      constructor() {
        const instance = new FakeAudio();
        audios.push(instance);
        return instance as unknown as HTMLAudioElement;
      }
    }
  );

  return { storage, audios };
};

describe("client-audio", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("does nothing and does not throw when Audio is unavailable", () => {
    stubWindowWithoutAudioContext();
    expect(() => startAmbientAudio()).not.toThrow();
  });

  it("persists and clamps volume", () => {
    stubWindowWithoutAudioContext();
    setAmbientAudioVolume(1.5);
    expect(getAmbientAudioVolume()).toBe(1);
    setAmbientAudioVolume(-1);
    expect(getAmbientAudioVolume()).toBe(0);
    setAmbientAudioVolume(0.4);
    expect(getAmbientAudioVolume()).toBe(0.4);
  });

  it("defaults to unmuted on a fresh load with no stored preference — the soundtrack is on by default", async () => {
    stubWindowWithoutAudioContext();
    vi.resetModules();
    const fresh = await import("./client-audio.js");
    expect(fresh.isAmbientAudioMuted()).toBe(false);
  });

  it("persists the muted flag, and updates it independently of readStoredMuted's own module-load default", () => {
    stubWindowWithoutAudioContext();
    setAmbientAudioMuted(true);
    expect(isAmbientAudioMuted()).toBe(true);
    setAmbientAudioMuted(false);
    expect(isAmbientAudioMuted()).toBe(false);
  });

  it("retries playback on the player's next interaction after play() is rejected", async () => {
    const { fakeAudio, fireWindowEvent } = stubWindowWithFakeAudio();
    vi.resetModules();
    const fresh = await import("./client-audio.js");

    fakeAudio.nextPlayResult = "reject";
    fresh.startAmbientAudio();
    await Promise.resolve();
    await Promise.resolve();
    expect(fakeAudio.playCount).toBe(1);

    // A blocked play() must not surface as an unhandled rejection — it should
    // just get retried on the next pointer/key interaction instead.
    fakeAudio.nextPlayResult = "resolve";
    fireWindowEvent("pointerdown");
    await Promise.resolve();
    expect(fakeAudio.playCount).toBe(2);
  });

  it("does not retry playback if the player is muted when the next interaction happens", async () => {
    const { fakeAudio, fireWindowEvent } = stubWindowWithFakeAudio();
    vi.resetModules();
    const fresh = await import("./client-audio.js");

    fakeAudio.nextPlayResult = "reject";
    fresh.startAmbientAudio();
    await Promise.resolve();
    await Promise.resolve();
    expect(fakeAudio.playCount).toBe(1);

    fresh.setAmbientAudioMuted(true);
    fireWindowEvent("pointerdown");
    await Promise.resolve();
    expect(fakeAudio.playCount).toBe(1);
  });

  it("retries immediately when re-enabled via startAmbientAudio after a prior failure", async () => {
    const { fakeAudio } = stubWindowWithFakeAudio();
    vi.resetModules();
    const fresh = await import("./client-audio.js");

    fakeAudio.nextPlayResult = "reject";
    fresh.startAmbientAudio();
    await Promise.resolve();
    await Promise.resolve();
    expect(fakeAudio.playCount).toBe(1);

    // Simulates re-checking the "Background Music" settings checkbox: the
    // module is already initialized, so this must retry rather than no-op.
    fakeAudio.nextPlayResult = "resolve";
    fresh.startAmbientAudio();
    expect(fakeAudio.playCount).toBe(2);
  });

  it("clears a pending interaction-retry listener when startAmbientAudio() retries directly, so a later interaction doesn't double-play", async () => {
    const { fakeAudio, fireWindowEvent } = stubWindowWithFakeAudio();
    vi.resetModules();
    const fresh = await import("./client-audio.js");

    // A failed play() arms a pointerdown/keydown retry listener.
    fakeAudio.nextPlayResult = "reject";
    fresh.startAmbientAudio();
    await Promise.resolve();
    await Promise.resolve();
    expect(fakeAudio.playCount).toBe(1);

    // Re-enabling via the settings checkbox retries directly — this must
    // disarm the stale listener from the failure above, not stack on top of it.
    fakeAudio.nextPlayResult = "resolve";
    fresh.startAmbientAudio();
    expect(fakeAudio.playCount).toBe(2);

    // A later, unrelated interaction must not trigger an extra play() call
    // from the listener that should have been cleared.
    fireWindowEvent("pointerdown");
    await Promise.resolve();
    expect(fakeAudio.playCount).toBe(2);
  });

  it("skips to the next track when the current one errors, and stops once every track has failed", async () => {
    const { fakeAudio } = stubWindowWithFakeAudio();
    vi.resetModules();
    const fresh = await import("./client-audio.js");

    fresh.startAmbientAudio();
    const firstSrc = fakeAudio.src;
    expect(fakeAudio.playCount).toBe(1);

    fakeAudio.dispatch("error");
    expect(fakeAudio.playCount).toBe(2);
    expect(fakeAudio.src).not.toBe(firstSrc);

    const secondSrc = fakeAudio.src;
    fakeAudio.dispatch("error");
    // Both tracks have now failed back-to-back — stop instead of looping forever.
    expect(fakeAudio.playCount).toBe(2);
    expect(fakeAudio.src).toBe(secondSrc);
  });

  it("does not surface an unhandled rejection when the sfx element's play() is interrupted by a rapid theme change", async () => {
    vi.stubGlobal("requestAnimationFrame", () => 0);
    const { audios } = stubWindowWithFakeAudioPerInstance();
    vi.resetModules();
    const fresh = await import("./client-audio.js");

    fresh.startAmbientAudio();
    fresh.playLocationTheme("dock");
    const sfxEl = audios[2] as FakeAudio; // [0] music bed, [1] AFC drop rocket (preloaded at start), [2] location theme
    // Simulates the browser rejecting play() because a second playLocationTheme()
    // call paused/reassigned src before the first play() promise settled.
    sfxEl.nextPlayResult = "reject";

    expect(() => fresh.playLocationTheme("town")).not.toThrow();
    // Let the rejected play() promise's microtask run; an unhandled
    // rejection here would previously trip the app's global error guard
    // and brick the whole page behind a fatal reload overlay.
    await Promise.resolve();
    await Promise.resolve();
  });

  it("does not pause or duck the war (tension/combat) music bed for a dock/town/wonder theme — it just layers on top", async () => {
    vi.stubGlobal("requestAnimationFrame", () => 0); // the calm→tension transition fades the bed; the fade animation itself isn't under test here
    const { audios } = stubWindowWithFakeAudioPerInstance();
    vi.resetModules();
    const fresh = await import("./client-audio.js");

    fresh.startAmbientAudio();
    const musicEl = audios[0] as FakeAudio;
    fresh.updateMusicForGameState({ combat: false, tension: true });
    musicEl.paused = false; // still "playing" the tension track

    fresh.playLocationTheme("dock");

    expect(musicEl.paused).toBe(false);
    const sfxEl = audios[2] as FakeAudio; // [0] music bed, [1] AFC drop rocket (preloaded at start), [2] location theme
    expect(sfxEl.playCount).toBe(1);
    expect(sfxEl.src).toContain("dock");
  });

  it("un-ducks the music bed immediately if a location theme fires during war mode while an earlier calm-mode duck was still in flight", async () => {
    vi.stubGlobal("requestAnimationFrame", () => 0);
    const { audios } = stubWindowWithFakeAudioPerInstance();
    vi.resetModules();
    const fresh = await import("./client-audio.js");

    fresh.startAmbientAudio();
    const musicEl = audios[0] as FakeAudio;

    // A dock theme starts while calm, ducking (pausing) the bed...
    fresh.playLocationTheme("dock");
    musicEl.pause();
    expect(musicEl.paused).toBe(true);

    // ...then combat starts before the dock theme's "ended" fires...
    fresh.updateMusicForGameState({ combat: true, tension: false });

    // ...and the player clicks a town tile before that pending duck resumes.
    // The war bed must resume right away, not stay paused until the town
    // theme itself ends.
    fresh.playLocationTheme("town");
    expect(musicEl.paused).toBe(false);

    const sfxEl = audios[2] as FakeAudio; // [0] music bed, [1] AFC drop rocket (preloaded at start), [2] location theme
    expect(sfxEl.src).toContain("town");
  });

  it("continues the calm music bed from where it was paused (not restarted) once a ducked location theme ends", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("requestAnimationFrame", () => 0); // fades aren't exercised here — just avoid a ReferenceError
    const { audios } = stubWindowWithFakeAudioPerInstance();
    vi.resetModules();
    const fresh = await import("./client-audio.js");

    fresh.startAmbientAudio();
    const musicEl = audios[0] as FakeAudio;
    musicEl.volume = 0.4;

    fresh.playLocationTheme("town");
    // The ducking fade calls pause() via requestAnimationFrame in a real
    // browser; simulate that it has completed and the bed is paused mid-track.
    musicEl.pause();

    const sfxEl = audios[2] as FakeAudio; // [0] music bed, [1] AFC drop rocket (preloaded at start), [2] location theme
    const playCountBeforeEnd = musicEl.playCount;
    sfxEl.dispatch("ended");
    vi.runAllTimers();

    expect(musicEl.playCount).toBeGreaterThan(playCountBeforeEnd);
    // No src reassignment on resume — currentTime is left untouched, so
    // playback continues where it stopped rather than restarting.
    expect(musicEl.paused).toBe(false);
    vi.useRealTimers();
  });

  it("preloads the AFC drop rocket when audio starts, so it is not still downloading when the drop begins", async () => {
    const { audios } = stubWindowWithFakeAudioPerInstance();
    vi.resetModules();
    const fresh = await import("./client-audio.js");

    fresh.startAmbientAudio();

    const dropEl = audios[1] as FakeAudio & { preload?: string };
    expect(dropEl.src).toContain("afc-drop-rocket");
    expect(dropEl.preload).toBe("auto");
    expect(dropEl.playCount).toBe(0);
  });

  it("plays the AFC drop rocket on its own element, layered over the music bed and any location theme", async () => {
    vi.stubGlobal("requestAnimationFrame", () => 0); // the theme's duck fade isn't under test here
    const { audios } = stubWindowWithFakeAudioPerInstance();
    vi.resetModules();
    const fresh = await import("./client-audio.js");
    fresh.setAmbientAudioMuted(false);

    fresh.startAmbientAudio();
    fresh.playLocationTheme("town");
    const musicEl = audios[0] as FakeAudio;
    const dropEl = audios[1] as FakeAudio;
    const sfxEl = audios[2] as FakeAudio;
    const sfxPlaysBefore = sfxEl.playCount;

    fresh.playAfcDropSound();

    expect(audios).toHaveLength(3);
    expect(dropEl.playCount).toBe(1);
    expect(sfxEl.paused).toBe(false);
    expect(sfxEl.playCount).toBe(sfxPlaysBefore);
    expect(musicEl.src).not.toContain("afc-drop");
  });

  it("keeps the AFC drop rocket silent before audio has started and while muted", async () => {
    const { audios } = stubWindowWithFakeAudioPerInstance();
    vi.resetModules();
    const fresh = await import("./client-audio.js");

    fresh.playAfcDropSound();
    expect(audios).toHaveLength(0);

    fresh.setAmbientAudioMuted(true);
    fresh.startAmbientAudio();
    fresh.playAfcDropSound();
    expect((audios[1] as FakeAudio).playCount).toBe(0);
  });

  it("plays the AFC drop rocket 10 dB under the player's music volume, and keeps it there when they change volume", async () => {
    const { audios } = stubWindowWithFakeAudioPerInstance();
    vi.resetModules();
    const fresh = await import("./client-audio.js");
    fresh.setAmbientAudioMuted(false);
    fresh.setAmbientAudioVolume(0.5);

    fresh.startAmbientAudio();
    fresh.playAfcDropSound();
    const dropEl = audios[1] as FakeAudio;
    expect(fresh.AFC_DROP_GAIN).toBeCloseTo(10 ** (-10 / 20), 2);
    expect(dropEl.volume).toBeCloseTo(0.5 * fresh.AFC_DROP_GAIN, 6);
    expect((audios[0] as FakeAudio).volume).toBeCloseTo(0.5, 6);

    fresh.setAmbientAudioVolume(0.8);
    expect(dropEl.volume).toBeCloseTo(0.8 * fresh.AFC_DROP_GAIN, 6);
  });
});

describe("city fanfare clip", () => {
  it("ships the file it plays, and lets the ring-out finish before the safety stop", async () => {
    const { existsSync } = await import("node:fs");
    const { fileURLToPath } = await import("node:url");
    const { CITY_FANFARE_MAX_MS, CITY_FANFARE_TRACK } = await import("./client-audio.js");
    expect(existsSync(fileURLToPath(new URL(`../../public${CITY_FANFARE_TRACK}`, import.meta.url)))).toBe(true);
    // city-fanfare.m4a is 8.75 s; the stop must not clip it.
    expect(CITY_FANFARE_MAX_MS).toBeGreaterThan(8_750);
  });
});
