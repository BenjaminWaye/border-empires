// @vitest-environment happy-dom
import { expect, it } from "vitest";
import { battlePreviewHtml } from "./client-hud-v2-battle.js";
import { writeHtml } from "./client-hud-v2-context.js";

const side = { id: "me", name: "Me", color: undefined, role: "YOU", sub: "" };

// Regression (fix check 2026-12-24, pt-oldphone): on a phone the attack sheet scrolls, and every option tapped
// repainted it back at the top.
it("keeps the attack sheet scrolled where it was when an option is picked", () => {
  document.body.innerHTML = `<div id="battle-body"></div>`;
  const html = (active: "normal" | "extra"): string =>
    battlePreviewHtml({
      title: "Dock", coords: { x: 1, y: 1 }, you: side, them: { ...side, id: "ai-3", name: "Rasmus" },
      efforts: ["normal", "extra"].map((key) => ({ key, label: key, amount: 60, active: key === active }))
    } as unknown as Parameters<typeof battlePreviewHtml>[0]);
  writeHtml("battle-body", html("normal"));
  const panel = document.querySelector<HTMLElement>(".v2b-panel")!;
  panel.scrollTop = 240;
  writeHtml("battle-body", html("extra"));
  const repainted = document.querySelector<HTMLElement>(".v2b-panel")!;
  expect(repainted).not.toBe(panel);
  expect(repainted.scrollTop).toBe(240);
});
