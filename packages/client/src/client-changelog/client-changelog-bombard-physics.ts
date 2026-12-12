import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const BOMBARD_PHYSICS_ENTRY: Omit<ClientChangelogEntry, "createdAt"> = {
  introducedIn: "2026.12.12",
  title: "Bombardments hit much harder on screen",
  why: "A bombardment was just a flat ring and a puff of smoke, which didn't feel like artillery landing.",
  changes: [
    "Shells now streak in trailing smoke and land one after another across the target area",
    "A hit bursts into a fireball and sparks, throws rocks that bounce and tumble to a stop, and leaves a smoke column and a scorch mark",
    "A miss throws up dirt and dust instead of fire",
    "Siege structures' purple bombardment gets the same treatment",
    "The 2D map now shows bombardments too; before, they only appeared on the 3D map",
    "If your device is set to reduce motion, you get a much lighter version"
  ]
};
