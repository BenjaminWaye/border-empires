class_name FxScript
extends RefCounted
## Helpers every fx recipe (fx_recipe_*.gd) uses, ported from the web's
## client-fx-physics/fx-script.ts. A recipe is a static func
## (sim: FxParticleSim, rand: RandomNumberGenerator, density: float) -> Array
## that fills the sim with everything that flies, falls, glows or billows
## (spawn delays lay out its whole timeline) and returns its flat ground marks.
##
## Local space: one unit = one tile, origin at the effect's tile centre, +y up,
## ground at y = 0.
##
## A ground mark is a Dictionary like the web's FxGroundMark:
## {kind: "ring"|"flash", x, z, atSec, durationSec, radius, color,
##  alpha? (0.85), fromRadius? (15% of radius), width? (ring band, tiles),
##  sustain? (0)}. Colours are Color or [r, g, b] (sRGB 0..1).

## Below this share of live effects, a new one plays at full density.
const BUSY_EFFECTS := 4


## Particle count for a family at a density (the web's fxCount), never below one.
static func count(base: float, density: float) -> int:
	return maxi(1, roundi(base * density))


## min + (max - min) * rand (the web's fxBetween).
static func between(rand: Variant, lo: float, hi: float) -> float:
	return lo + (hi - lo) * rand.randf()


## A colour from a Color or an [r, g, b] array (sRGB 0..1).
static func rgb(value: Variant) -> Color:
	if value is Color:
		return value
	if value is Array and (value as Array).size() >= 3:
		return Color(float(value[0]), float(value[1]), float(value[2]))
	return Color.WHITE


## Straight blend of two colours (the web's fxMix), alpha kept at 1.
static func mix(a: Variant, b: Variant, t: float) -> Color:
	var ca := rgb(a)
	var cb := rgb(b)
	return Color(ca.r + (cb.r - ca.r) * t, ca.g + (cb.g - ca.g) * t, ca.b + (cb.b - ca.b) * t)


## Ring/flash progress `age_sec` after the effect spawned (fxMarkFrame):
## [grow, radius, opacity], or [] when the mark is not showing.
static func mark_frame(mark: Dictionary, age_sec: float) -> Array:
	var since := age_sec - float(mark.get("atSec", 0.0))
	var duration := float(mark.get("durationSec", 0.0))
	if since < 0.0 or since >= duration:
		return []
	var t := since / duration
	var peak := float(mark.get("alpha", 0.85))
	var sustain := clampf(float(mark.get("sustain", 0.0)), 0.0, 0.95)
	var fade := 1.0 if t <= sustain else (1.0 - t) / (1.0 - sustain)
	var radius := float(mark.get("radius", 0.0))
	if String(mark.get("kind", "")) == "ring":
		var grow := 1.0 - (1.0 - t) * (1.0 - t)
		var from := float(mark.get("fromRadius", radius * 0.15))
		return [grow, from + (radius - from) * grow, peak * fade * fade]
	var swell := 0.5 + 0.5 * minf(1.0, t * 3.0)
	return [swell, radius * swell, peak * fade]


## Seconds until every particle and mark a script produced has finished (fxScriptDurationSec).
static func duration_sec(sim: FxParticleSim, marks: Array) -> float:
	var end := sim.remaining_sec()
	for mark: Dictionary in marks:
		end = maxf(end, float(mark.get("atSec", 0.0)) + float(mark.get("durationSec", 0.0)))
	return end


## Density for a new effect given how many are already playing, the OS
## reduce-motion preference and the adaptive fx quality (fxDensityFor).
static func density_for(live_effects: int) -> float:
	var motion := 0.35 if ScoutMotionGate.prefers_reduced_motion() else 1.0
	var busy := 0.55 if live_effects >= BUSY_EFFECTS else 1.0
	return motion * busy * FxQuality.shared().quality()
