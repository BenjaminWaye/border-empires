class_name FxWorldbreakerLight
extends FxEffect
## The Worldbreaker Shot's real light (FxRecipeWorldbreakerBlast draws its
## volume): the land round the target lit red while the lance locks on, a
## blinding white flash when the shell lands, then the fireball's orange
## glow on everything near it, dying over several seconds.

const DURATION_MS := WorldbreakerTimeline.IMPACT_MS + 7000.0
const RANGE := 16.0
const HEIGHT := 2.5
const LOCK_RED := Color(1.0, 0.3, 0.18)
const FLASH_WHITE := Color(1.0, 0.95, 0.85)
const FIRE_ORANGE := Color(1.0, 0.5, 0.18)

var _light: OmniLight3D


func begin() -> void:
	duration_ms = DURATION_MS
	_light = OmniLight3D.new()
	_light.omni_range = RANGE
	_light.omni_attenuation = 1.4
	_light.shadow_enabled = false
	_light.position.y = HEIGHT
	_light.light_energy = 0.0
	root.add_child(_light)


## [energy, colour] `age_ms` after the strike was announced.
static func light_at(age_ms: float) -> Array:
	var impact := WorldbreakerTimeline.IMPACT_MS
	if age_ms < impact:
		var lock := clampf(age_ms / impact, 0.0, 1.0)
		return [lock * lock * 2.5, LOCK_RED]
	var since := age_ms - impact
	if since < 120.0:
		return [lerpf(9.0, 6.0, since / 120.0), FLASH_WHITE]
	if since < 900.0:
		var t := (since - 120.0) / 780.0
		return [lerpf(6.0, 3.0, t), FLASH_WHITE.lerp(FIRE_ORANGE, t)]
	var fade := clampf((since - 900.0) / (DURATION_MS - impact - 900.0), 0.0, 1.0)
	return [3.0 * (1.0 - fade) * (1.0 - fade), FIRE_ORANGE]


func update(age_ms: float, _now_ms: float) -> bool:
	var light: Array = light_at(age_ms)
	_light.light_energy = light[0]
	_light.light_color = light[1]
	return true

