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

export const ABILITY_PHYSICS_FX_ENTRY: Omit<ClientChangelogEntry, "createdAt"> = {
  introducedIn: "2026.12.12",
  title: "Crystal abilities, monuments and siege towers get physical effects, and strikes scorch the ground",
  why: "Crystal abilities and monument powers were flat flashes and rings; they should feel like something big just happened.",
  changes: [
    "Aether Lance, Siphon, Retort Recast, Aegis Lock, Survey Sweep, Reveal Empire and Reveal Empire Stats each have their own effect, with shards, sparks and dust that fly, bounce and settle",
    "The Sovereign Siege Engine strike, Imperial Exchange levy, Astral Dock launch and Unsettle are much bigger too",
    "Siege Batteries, Siege Towers and Dread Towers now visibly fire: a muzzle blast, a shell arcing to the target and a purple impact that throws debris. A Tower fires a three-shell volley, and a Dread Tower charges up before its much bigger blast",
    "Sky Dock bombardment hits and Siege Engine strikes now leave scorch marks every player can see for 24 hours; fresh burns glow with embers, and they fade out over the last few hours",
    "All of these now show on the 2D map as well as the 3D map"
  ]
};
