class_name FxwSalvageTimeline
extends RefCounted
## M19: the salvage delivery's shared timeline and geometry, ported from
## client-salvage-delivery-fx.ts (ms from the start; tiles from the Works'
## centre, +dx east, +dy south).

const PACE := 1.5
const DESCENT_MS := 2200.0 * PACE
const RAMP_OPEN_MS := 450.0 * PACE
const MARCH_START_MS := DESCENT_MS + RAMP_OPEN_MS
const MARCHERS := 6
const STAGGER_MS := 260.0 * PACE
const RAMP_WALK_MS := 400.0 * PACE
const GROUND_WALK_MS := 1700.0 * PACE
const FADE_FROM := 0.55
const LAST_OFF_RAMP_MS := MARCH_START_MS + (MARCHERS - 1) * STAGGER_MS + RAMP_WALK_MS
const RAMP_CLOSE_START_MS := LAST_OFF_RAMP_MS + 50.0 * PACE
const RAMP_CLOSE_MS := 400.0 * PACE
const DEPART_START_MS := RAMP_CLOSE_START_MS + RAMP_CLOSE_MS + 100.0 * PACE
const DEPART_MS := 1600.0 * PACE
const TOTAL_MS := DEPART_START_MS + DEPART_MS
const ORBIT_HEIGHT := 5.5
const HOVER := 0.42
const RAMP_HINGE_DY := 0.38
const RAMP_LENGTH := 0.6
const APPROACH_DY := -2.6
const DIVE_PITCH := 0.42
const MARCH_RADIUS := 3


static func ramp_open_angle() -> float:
	return asin(HOVER / RAMP_LENGTH)


static func ramp_foot_dy() -> float:
	return RAMP_HINGE_DY + RAMP_LENGTH * cos(ramp_open_angle())


static func _c(v: float) -> float:
	return clampf(v, 0.0, 1.0)


static func _out(t: float) -> float:
	return 1.0 - (1.0 - t) * (1.0 - t)


static func _in(t: float) -> float:
	return t * t


## salvageShipAt.
static func ship(age: float) -> Dictionary:
	if age < 0.0 or age >= TOTAL_MS:
		return {"visible": false}
	var fall := _c(age / DESCENT_MS)
	var rise := _c((age - DEPART_START_MS) / DEPART_MS)
	var departing := age >= DEPART_START_MS
	var height := lerpf(HOVER, ORBIT_HEIGHT, _in(rise)) if departing else lerpf(ORBIT_HEIGHT, HOVER, _out(fall))
	var slant := _in(_c((rise - 0.15) / 0.85)) if departing else 1.0 - _out(_c(fall / 0.8))
	var pitch := -DIVE_PITCH * 0.8 * _out(_c(rise / 0.5)) if departing else DIVE_PITCH * (1.0 - _out(_c(fall / 0.85)))
	var opening := _c((age - DESCENT_MS) / RAMP_OPEN_MS)
	var closing := _c((age - RAMP_CLOSE_START_MS) / RAMP_CLOSE_MS)
	var burn := 0.25
	if not departing and age < DESCENT_MS:
		burn = 0.45 + 0.55 * fall
	elif departing:
		burn = 0.7 + 0.3 * (1.0 - rise)
	var landing := (age - DESCENT_MS * 0.7) / (1500.0 * PACE)
	var liftoff := (age - DEPART_START_MS) / (1000.0 * PACE)
	return {
		"visible": true, "height": height, "dy": APPROACH_DY * slant, "pitch": pitch,
		"alpha": _c(age / (250.0 * PACE)) * (1.0 - _c((rise - 0.6) / 0.4)),
		"ramp": _out(opening) * (1.0 - _in(closing)), "burn": burn,
		"heat": 0.0 if departing else _c(age / (180.0 * PACE)) * (1.0 - _c(fall / 0.55)),
		"legs": 1.0 - _c(rise / 0.25) if departing else _c((fall - 0.65) / 0.3),
		"dust": maxf(_pulse(landing), _pulse(liftoff) * 0.7),
	}


static func _pulse(p: float) -> float:
	return 0.0 if p <= 0.0 or p >= 1.0 else sin(PI * p)


## salvageNavLight: 0..1 for light 0 port, 1 starboard, 2 strobe.
static func nav_light(age: float, index: int) -> float:
	if index == 2:
		return 1.0 if fmod(age, 900.0) < 70.0 else 0.0
	return 0.35 + 0.65 * (1.0 if fmod(age + index * 450.0, 1200.0) < 600.0 else 0.0)


## salvageMarcherAt: {visible, dx, dy, lift, progress, alpha, scale}.
static func marcher(target: Vector2, index: int, age: float) -> Dictionary:
	var t := age - MARCH_START_MS - index * STAGGER_MS
	if t < 0.0 or t >= RAMP_WALK_MS + GROUND_WALK_MS:
		return {"visible": false}
	var bob := absf(sin(t / (95.0 * PACE))) * 0.025
	if t < RAMP_WALK_MS:
		var p := t / RAMP_WALK_MS
		return {"visible": true, "dx": 0.0, "dy": lerpf(RAMP_HINGE_DY, ramp_foot_dy(), p), "lift": HOVER * (1.0 - p) + bob, "progress": 0.0, "alpha": _c(p * 4.0), "scale": 1.0, "ramp": true}
	var q := (t - RAMP_WALK_MS) / GROUND_WALK_MS
	var fade := _c((q - FADE_FROM) / (1.0 - FADE_FROM))
	return {"visible": true, "dx": lerpf(0.0, target.x, q), "dy": lerpf(ramp_foot_dy(), target.y, q), "lift": bob * (1.0 - fade), "progress": q, "alpha": 1.0 - fade, "scale": 1.0 - fade * 0.45, "ramp": false}


## salvageMarcherTargets: the House's own tiles round the Works, one per compass sector first.
static func targets(own: Callable) -> Array[Vector2]:
	var candidates: Array = []
	for dy in range(-MARCH_RADIUS, MARCH_RADIUS + 1):
		for dx in range(-MARCH_RADIUS, MARCH_RADIUS + 1):
			var dist := Vector2(dx, dy).length()
			if dist < 1.5 or dist > MARCH_RADIUS + 0.5:
				continue
			if bool(own.call(dx, dy)):
				candidates.append([Vector2(dx, dy), dist, atan2(dy, dx)])
	var result: Array[Vector2] = []
	if candidates.is_empty():
		for i in MARCHERS:
			var angle := PI / 2.0 + ((i - (MARCHERS - 1) / 2.0) / MARCHERS) * PI * 1.6
			result.append(Vector2(cos(angle) * 2.0, sin(angle) * 2.0))
		return result
	candidates.sort_custom(func(a: Array, b: Array) -> bool: return a[1] < b[1] or (a[1] == b[1] and a[2] < b[2]))
	var used := {}
	var picked: Array = []
	for c: Array in candidates:
		var sector := int(floor((float(c[2]) + PI) / TAU * MARCHERS)) % MARCHERS
		if not used.has(sector):
			used[sector] = true
			picked.append(c)
	for c: Array in candidates:
		if picked.size() < MARCHERS and not picked.has(c):
			picked.append(c)
	for i in MARCHERS:
		result.append((picked[i % picked.size()] as Array)[0])
	return result
