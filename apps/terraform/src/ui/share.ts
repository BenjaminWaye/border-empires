import { ordinal } from "./report.js";
import { h } from "./dom.js";

export type Result = { readonly house: string; readonly place: number; readonly points: number; readonly days: number; readonly daily: boolean; readonly seed: number };

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** A daily planet's seed is its date: 20261227 is 27 Dec. */
const dateOf = (seed: number): string => `${seed % 100} ${MONTHS[(Math.floor(seed / 100) % 100) - 1] ?? ""}`;

/** One line to send to a friend, who can play the very same planet if it was the daily one. */
export const resultText = ({ house, place, points, days, daily, seed }: Result): string =>
  `${daily ? `Today's planet, ${dateOf(seed)}` : "I brought a dead planet to life"}: ${place === 1 ? "I won" : `${ordinal(place)} of 8`} with ${points} points as ${house}, in ${days} days.`;

/** Sends the result and the picture where the device can, and copies the words where it can't. */
export const shareButton = (result: Result, picture: Promise<string>): HTMLButtonElement => {
  const button = h("button", {}, "Share your result");
  // A page inside another one has no address of its own worth sending.
  const text = `${resultText(result)}${window.top === window ? ` ${location.origin}${location.pathname}` : ""}`;
  let files: File[] = [];
  void picture.then((image) => fetch(image)).then((answer) => answer.blob()).then((blob) => { files = [new File([blob], "my-planet.jpg", { type: "image/jpeg" })]; }).catch(() => undefined);
  button.onclick = async () => {
    try {
      const both = { text, files };
      if (files.length && navigator.canShare?.(both)) { await navigator.share(both); return; }
      if (typeof navigator.share === "function") { await navigator.share({ text }); return; }
      await navigator.clipboard.writeText(text);
      button.textContent = "Copied. Paste it to a friend";
    } catch (problem) {
      if (problem instanceof DOMException && problem.name === "AbortError") return;
      try { await navigator.clipboard.writeText(text); button.textContent = "Copied. Paste it to a friend"; } catch { button.textContent = text; }
    }
  };
  return button;
};
