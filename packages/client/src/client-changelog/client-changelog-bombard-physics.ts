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
    "The siege models react when they fire: a Battery's gun kicks back in its cradle, a Siege Tower's rail channel surges with light before the accelerator jolts back, and a Dread Tower's core swells while its rings spin up",
    "Aegis Lock sends a wave out to the edge of its 30-tile field, then raises a dome of light over the whole area",
    "The Sovereign Siege Engine strike, Imperial Exchange levy, Astral Dock launch and Unsettle are much bigger too",
    "Siege Batteries, Siege Towers and Dread Towers now visibly fire. A Battery lobs a shell from its cannon. A Siege Tower charges its split-rail accelerator and fires a beam. A Dread Tower spins up its reactor and sweeps a much bigger beam across the target, then the ground erupts",
    "Sky Dock bombardment hits and Siege Engine strikes now leave scorch marks every player can see for 24 hours; fresh burns glow with embers, and they fade out over the last few hours",
    "Glows and shockwave rings keep their colour on grass and snow instead of washing out to white, and Retort Recast to Farm now throws golden fragments that show up on green ground",
    "All of these now show on the 2D map as well as the 3D map"
  ]
};
