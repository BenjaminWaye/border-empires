import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const read = (path: string): string => readFileSync(new URL(path, import.meta.url), "utf8");

// UI review 2026-11-28: every sign-in button label rendered at 12px. `.panel-btn` (later in style.css, same
// specificity) overrode the auth button font sizes.
describe("auth button label size", () => {
  it("sizes the sign-in buttons with a selector that outranks the generic .panel-btn", () => {
    const css = read("./client-auth-sizing-style.css");
    const top = css.match(/^\.panel-btn\.auth-primary-sso,\s*\.panel-btn\.auth-email-cta\s*\{([^}]*)\}/m)?.[1] ?? "";
    expect(top).toMatch(/font-size:\s*17px/);
  });

  it("gives the sign-in card at least 20px side padding up to 720px, clear of the 8px bevel", () => {
    const css = read("./client-auth-sizing-style.css");
    const block = css.match(/@media \(max-width: 720px\) \{\s*\.auth-panel \{([^}]*)\}/)?.[1] ?? "";
    expect(Number(block.match(/padding-left:\s*(\d+)px/)?.[1])).toBeGreaterThanOrEqual(20);
    expect(Number(block.match(/padding-right:\s*(\d+)px/)?.[1])).toBeGreaterThanOrEqual(20);
  });

  it("is loaded after style.css so it is not itself overridden", () => {
    const styles = read("../client-styles.ts");
    const base = styles.indexOf('"./style.css"');
    const sizing = styles.indexOf('"./client-auth-sizing/client-auth-sizing-style.css"');
    expect(base).toBeGreaterThanOrEqual(0);
    expect(sizing).toBeGreaterThan(base);
  });
});
