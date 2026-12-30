// Line icons for the orb's action button (client-hud-v2-done.ts), in a 24 box. The Godot client draws the same paths
// from apps/godot-client/icons/actions/.

const PATHS = {
  attack: "M4 3 L17 16 M20 3 L7 16 M13.5 19.5 L20.5 12.5 M10.5 19.5 L3.5 12.5 M17.5 16.5 L21 20 M6.5 16.5 L3 20",
  flag: "M6 22 V3 M6 4 H19 L15.5 8.5 L19 13 H6",
  food: "M12 22 V8 M12 9 C9 8 8.5 5 12 2 C15.5 5 15 8 12 9 M12 14 C8 14 6 12 6 8.5 C10 8.5 12 10.5 12 14 M12 14 C16 14 18 12 18 8.5 C14 8.5 12 10.5 12 14 M12 19.5 C8 19.5 6 17.5 6 14 C10 14 12 16 12 19.5 M12 19.5 C16 19.5 18 17.5 18 14 C14 14 12 16 12 19.5",
  garrison: "M3 21 V7 H7 V4 H10 V7 H14 V4 H17 V7 H21 V21 Z M9 21 V16 A3 3 0 0 1 15 16 V21",
  build: "M2.5 21 H21.5 M5 21 V10.5 L12 3.5 L19 10.5 V21 M9.5 21 V14.5 H14.5 V21",
  upgrade: "M12 21 V9 M6.5 14 L12 8.5 L17.5 14 M5 7.5 L12 2.5 L19 7.5",
  manifest: "M6 2.5 H18 V21.5 L15 19.5 L12 21.5 L9 19.5 L6 21.5 Z M9.5 7.5 H14.5 M9.5 11 H14.5 M9.5 14.5 H12.5",
  waystation: "M4 9 L12 4.5 L20 9 V17 L12 21.5 L4 17 Z M4 9 L12 13.5 L20 9 M12 13.5 V21.5",
  expand: "M9 9 L3.5 3.5 M3.5 8.5 V3.5 H8.5 M15 9 L20.5 3.5 M15.5 3.5 H20.5 V8.5 M9 15 L3.5 20.5 M3.5 15.5 V20.5 H8.5 M15 15 L20.5 20.5 M20.5 15.5 V20.5 H15.5",
  explore: "M2.5 7 H8.5 M15.5 7 H21.5 M5.5 7 V10 H18.5 V7 M8 10 V13.5 A2.5 2.5 0 0 0 10.5 16 H13.5 A2.5 2.5 0 0 0 16 13.5 V10 M12 12.5 V13.5 M9.5 16 L8 19 M14.5 16 L16 19",
  afc: "M12 2 C15.5 5 16.5 9 16 15 H8 C7.5 9 8.5 5 12 2 Z M8 11 L4 16 V20 L8 17.5 M16 11 L20 16 V20 L16 17.5 M10 18.5 V21.5 M14 18.5 V21.5 M12 8 V10"
} as const;

export type FaceIcon = keyof typeof PATHS;

export const faceIconSvg = (icon: FaceIcon): string =>
  `<svg class="hud-v2-face-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="${PATHS[icon]}"/></svg>`;
