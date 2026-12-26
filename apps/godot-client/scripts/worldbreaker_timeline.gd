class_name WorldbreakerTimeline
extends RefCounted
## One timeline for a Worldbreaker Shot (Sovereign Siege Engine Strike),
## shared by everything that plays it so they stay in step: the web's
## worldbreaker-shot-timeline.ts.
##
##   0 .. CHARGE      the engine charges: energy pours into the barrel and the
##                    ground starts to rumble; a red lance locks onto the target.
##   CHARGE           the engine fires: the shell leaves the barrel, the gun kicks.
##   CHARGE .. IMPACT the shell flies, and comes down on the target.
##   IMPACT           the crater is torn open and the whole world shakes.
##
## The charge plays at the engine (FxRecipeSiegeCharge), the lance, shell and
## blast at the target (FxRecipeSiegeStrike). Both start when the strike
## announcement arrives, for every player; the server applies the blast
## IMPACT_DELAY_MS later.

## SOVEREIGN_SIEGE_ENGINE_STRIKE_IMPACT_DELAY_MS.
const IMPACT_DELAY_MS := 2900.0
## The server lands the blast this long after announcing the shot, so the effect hits when the map changes.
const IMPACT_SEC := IMPACT_DELAY_MS / 1000.0
## Longer than the web's 0.5 s, so the shell is seen leaving the barrel (owner, 2026-12-26).
const FLIGHT_SEC := 1.0
const CHARGE_SEC := IMPACT_SEC - FLIGHT_SEC
## How long after impact the world keeps shaking.
const AFTERSHOCK_MS := 2200.0
const CHARGE_MS := CHARGE_SEC * 1000.0
const IMPACT_MS := IMPACT_SEC * 1000.0
## Peak rumble while charging, as a share of the impact jolt.
const CHARGE_RUMBLE := 0.12
## The kick the firing gives the ground, as a share of the impact jolt.
const FIRE_KICK := 0.35
## Milliseconds from the start of the shot until the shaking has died away.
const SHAKE_TOTAL_MS := IMPACT_MS + AFTERSHOCK_MS
## The popup and feed line wait for the dust to settle a moment after impact.
const NEWS_AFTER_IMPACT_MS := 900.0


## Shake strength 0..1 at `age_ms` after the shot began: a rumble building
## through the charge, a kick as the engine fires, then the impact jolt dying away.
static func shake_intensity(age_ms: float) -> float:
	if age_ms < 0.0 or age_ms >= SHAKE_TOTAL_MS:
		return 0.0
	if age_ms < CHARGE_MS:
		return CHARGE_RUMBLE * pow(age_ms / CHARGE_MS, 2.0)
	if age_ms < IMPACT_MS:
		var since := (age_ms - CHARGE_MS) / (IMPACT_MS - CHARGE_MS)
		return CHARGE_RUMBLE + (FIRE_KICK - CHARGE_RUMBLE) * (1.0 - since)
	var decay := 1.0 - (age_ms - IMPACT_MS) / AFTERSHOCK_MS
	return decay * decay


## Shake offset at `age_ms`, in units of the renderer's peak amplitude: a mix
## of incommensurate sines so it never settles into an obvious loop.
static func shake_offset(age_ms: float) -> Vector3:
	var strength := shake_intensity(age_ms)
	if strength <= 0.0:
		return Vector3.ZERO
	return Vector3(
		(sin(age_ms * 0.091) * 0.7 + sin(age_ms * 0.237) * 0.3) * strength,
		sin(age_ms * 0.131) * 0.35 * strength,
		(cos(age_ms * 0.073) * 0.7 + cos(age_ms * 0.191) * 0.3) * strength)
