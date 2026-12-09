import { afterEach, describe, expect, it } from "vitest";
import { pendingActionMarkers, resetActionMarkers } from "../client-action-markers/client-action-markers.js";
import { ACCEPTED_ACTION_LABELS, acceptedFrontierSilence, announceFrontierAccepted, frontierAcceptedLabel } from "./client-accepted-action-labels.js";

const markerText = (): string | undefined => { const m = pendingActionMarkers().at(-1); return m ? `${m.label}@${m.x},${m.y}` : undefined; };

afterEach(() => resetActionMarkers());

describe("accepted action labels", () => {
  it("maps each confirmed order to one short state line", () => {
    expect(ACCEPTED_ACTION_LABELS).toEqual({
      ATTACK: "Attack sent",
      EXPAND: "Expanding",
      TRUCE_OFFER: "Truce offered",
      SET_MUSTER: "Flag raised",
      CLEAR_MUSTER: "Flag disbanded",
      CLEAR_ALLY_MUSTER: "Flag sent home"
    });
  });

  it("labels a hand-ordered ATTACK or EXPAND, never a silent one", () => {
    expect(frontierAcceptedLabel("ATTACK", false)).toBe("Attack sent");
    expect(frontierAcceptedLabel("EXPAND", false)).toBe("Expanding");
    expect(frontierAcceptedLabel("EXPAND", true)).toBeUndefined();
    expect(frontierAcceptedLabel("ATTACK", true)).toBeUndefined();
    expect(frontierAcceptedLabel("SETTLE", false)).toBeUndefined();
  });

  it("keeps an Expand To hop and a flag's auto-fire silent", () => {
    const target = { x: 3, y: 4 };
    expect(acceptedFrontierSilence({ silent: true, target }, target, "c1")).toEqual({ silent: true, fromMusterAdvance: false });
    expect(acceptedFrontierSilence({ silent: true, target: { x: 9, y: 9 } }, target, "c1")).toEqual({ silent: false, fromMusterAdvance: false });
    expect(acceptedFrontierSilence(undefined, target, "c1").silent).toBe(false);
    expect(acceptedFrontierSilence(undefined, target, "territory-auto:muster-advance:f1")).toEqual({ silent: true, fromMusterAdvance: true });
  });

  it("puts the line on the target tile when the server accepts", () => {
    announceFrontierAccepted({ x: 7, y: 8 }, "ATTACK", false);
    expect(markerText()).toBe("Attack sent@7,8");
    announceFrontierAccepted({ x: 1, y: 2 }, "EXPAND", true);
    expect(markerText()).toBe("Attack sent@7,8");
  });
});
