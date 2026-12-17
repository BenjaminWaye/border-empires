class_name BldxPodFlight
extends RefCounted
## Row M34: the delivery of a parts pod from the owner's AFC to a construction
## site by the AFC's courier drone, ported from
## client-map-3d-construction-pod-flight.ts as pure maths of (plan, age ms).
## Beats: fabricate (the drone spools up on the AFC's crown and lowers its line
## into the glass chamber while the AFC prints the pod), hoist, cruise (a
## banked low arc, the pod swinging on its line), lower (the winch sets the pod
## on the parts stack), unpack (lid pops, walls fold open, frame collapses);
## meanwhile the drone turns home and docks in the crown. Positions are local
## to the landing point with the AFC at (from_x, 0, from_z); the pod's is its
## bottom centre, the drone's its hull centre.

const FABRICATE_MS := 620.0
const HOIST_MS := 440.0
const TRANSIT_BASE_MS := 520.0
const TRANSIT_MS_PER_TILE := 135.0
const MIN_TRANSIT_MS := 400.0
const RETURN_SHARE := 0.8
const LOWER_MS := 900.0
const RELEASE_MS := 300.0
const DOCK_MS := 340.0
const UNPACK_MS := 1060.0
const CHAMBER_Y := 0.39
const AFC_CAP_Y := 1.18
const PARKED_Y := 1.24
const AFC_HOVER_Y := 1.66
const SITE_HOVER_Y := 1.05
const BELLY := 0.035
const SLING := 0.1
const BODY_HEIGHT := 0.14
const HANG := BELLY + SLING + BODY_HEIGHT
const RELEASE_RISE := 0.07
const CRUISE_BASE := 0.25
const CRUISE_PER_TILE := 0.06
const CRUISE_MAX_EXTRA := 0.75
const CLIMB_OVERSHOOT := 0.1
const APPROACH_SHARE := 0.22
const SAMPLE_MS := 16.0
const LEAN_PER_SPEED := 22.0
const LEAN_PER_ACCEL := 9000.0
const MAX_LEAN := 0.6
const SWING_PER_ACCEL := 14000.0
const SWING_LAG_MS := 150.0
const MAX_SWING := 0.42
const DRONE_GROW_MS := 220.0
const CRATES_REVEAL_MS := 40.0
const PHASE_SHARE_TO_LAND := 0.25

var from_x := 0.0
var from_z := 0.0
var distance := 0.0
var heading := 0.0
var cruise_y := 0.0
var hoist_at := 0.0
var cruise_at := 0.0
var lower_at := 0.0
var touchdown_at := 0.0
var return_at := 0.0
var dock_at := 0.0
var drone_gone_at := 0.0
var end_at := 0.0


static func smooth(t: float) -> float:
	return t * t * (3.0 - 2.0 * t)


static func smoother(t: float) -> float:
	return t * t * t * (t * (6.0 * t - 15.0) + 10.0)


static func ease_out_cubic(t: float) -> float:
	return 1.0 - pow(1.0 - t, 3.0)


static func ease_out_back(t: float) -> float:
	return 1.0 + 2.6 * pow(t - 1.0, 3.0) + 1.6 * pow(t - 1.0, 2.0)


## 0 -> 1 -> 0 over t in 0..1.
static func bump(t: float) -> float:
	return 0.0 if t <= 0.0 or t >= 1.0 else sin(PI * t)


## Progress of `age` through the window [start, start + span], clamped.
static func win(age: float, start: float, span: float) -> float:
	return clampf((age - start) / span, 0.0, 1.0)


## podTransitBudgetMs: the share of a build phase a delivery may take to land.
static func transit_budget(phase_ms: float) -> float:
	return maxf(MIN_TRANSIT_MS, phase_ms * PHASE_SHARE_TO_LAND - (FABRICATE_MS + HOIST_MS + LOWER_MS))


static func plan(fx: float, fz: float, max_transit := INF) -> BldxPodFlight:
	var p := BldxPodFlight.new()
	p.from_x = fx
	p.from_z = fz
	p.distance = Vector2(fx, fz).length()
	var transit := minf(TRANSIT_BASE_MS + TRANSIT_MS_PER_TILE * p.distance, maxf(MIN_TRANSIT_MS, max_transit))
	p.hoist_at = FABRICATE_MS
	p.cruise_at = p.hoist_at + HOIST_MS
	p.lower_at = p.cruise_at + transit
	p.touchdown_at = p.lower_at + LOWER_MS
	p.return_at = p.touchdown_at + RELEASE_MS
	p.dock_at = p.return_at + transit * RETURN_SHARE
	p.drone_gone_at = p.dock_at + DOCK_MS
	p.heading = atan2(-fx, -fz) if p.distance > 1e-6 else 0.0
	p.cruise_y = AFC_HOVER_Y + minf(CRUISE_MAX_EXTRA, CRUISE_BASE + CRUISE_PER_TILE * p.distance)
	p.end_at = maxf(p.touchdown_at + UNPACK_MS, p.drone_gone_at)
	return p


## Cubic Bezier from the hover over the AFC's crown to the hover over the stack.
func _trip(t: float) -> Vector3:
	var u := smoother(t)
	var a := 1.0 - u
	var b0 := a * a * a
	var b1 := 3.0 * a * a * u
	var b2 := 3.0 * a * u * u
	var b3 := u * u * u
	return Vector3(
		b0 * from_x + b1 * from_x * (1.0 - APPROACH_SHARE) + b2 * from_x * APPROACH_SHARE,
		b0 * AFC_HOVER_Y + b1 * (cruise_y + CLIMB_OVERSHOOT) + b2 * cruise_y + b3 * SITE_HOVER_Y,
		b0 * from_z + b1 * from_z * (1.0 - APPROACH_SHARE) + b2 * from_z * APPROACH_SHARE)


## The drone's hull centre at `age`.
func drone_position(age: float) -> Vector3:
	if age < cruise_at:
		return Vector3(from_x, PARKED_Y + (AFC_HOVER_Y - PARKED_Y) * smooth(win(age, 60.0, 440.0)), from_z)
	if age < lower_at:
		return _trip((age - cruise_at) / (lower_at - cruise_at))
	if age < return_at:
		var bob := 0.012 * sin((age - lower_at) * 0.009)
		return Vector3(0, SITE_HOVER_Y + bob * (1.0 - win(age, touchdown_at, 120.0)) + RELEASE_RISE * ease_out_cubic(win(age, touchdown_at, RELEASE_MS)), 0)
	if age < dock_at:
		var t := (age - return_at) / (dock_at - return_at)
		var p := _trip(1.0 - t)
		p.y += RELEASE_RISE * (1.0 - smooth(t))
		return p
	return Vector3(from_x, AFC_HOVER_Y - (AFC_HOVER_Y - PARKED_Y) * smooth(win(age, dock_at, DOCK_MS)), from_z)


func drone_scale(age: float) -> float:
	return minf(smooth(win(age, 0.0, DRONE_GROW_MS)), 1.0 - smooth(win(age, dock_at + DOCK_MS * 0.35, DOCK_MS * 0.65)))


func drone_yaw(age: float) -> float:
	return heading + PI * smooth(win(age, touchdown_at + 20.0, RELEASE_MS - 40.0))


func drone_rotor(age: float) -> float:
	if age < hoist_at:
		return 0.3 + 0.7 * smooth(win(age, 0.0, 380.0))
	if age < touchdown_at:
		return 1.0
	if age < dock_at:
		return 0.85
	return 0.85 - 0.55 * win(age, dock_at, DOCK_MS)


## Along-track speed (tiles/ms) and acceleration (tiles/ms^2) of the drone.
func _motion(age: float) -> Vector2:
	var sign_ := 1.0 if age < touchdown_at else -1.0
	var dx := -from_x / distance * sign_
	var dz := -from_z / distance * sign_
	var s0 := drone_position(age - SAMPLE_MS)
	var s1 := drone_position(age)
	var s2 := drone_position(age + SAMPLE_MS)
	var a0 := s0.x * dx + s0.z * dz
	var a1 := s1.x * dx + s1.z * dz
	var a2 := s2.x * dx + s2.z * dz
	return Vector2((a2 - a0) / (2.0 * SAMPLE_MS), (a2 - 2.0 * a1 + a0) / (SAMPLE_MS * SAMPLE_MS))


func _in_flight(age: float) -> bool:
	return distance > 1e-6 and ((age >= cruise_at and age < lower_at) or (age >= return_at and age < dock_at))


## Pitch along the drone's facing (positive = nose down): it tips into the trip, carries a lean at speed, tips back to brake.
func drone_lean(age: float) -> float:
	if not _in_flight(age):
		return 0.0
	var m := _motion(age)
	return clampf(LEAN_PER_SPEED * m.x + LEAN_PER_ACCEL * m.y, -MAX_LEAN, MAX_LEAN)


## The pod's swing on its line (positive = trailing behind the drone).
func pod_swing(age: float) -> float:
	if age < cruise_at or age >= touchdown_at or distance < 1e-6:
		return 0.0
	var lagged := age - SWING_LAG_MS
	var driven := SWING_PER_ACCEL * _motion(lagged).y if lagged >= cruise_at and lagged < lower_at else 0.0
	var settle := -0.14 * minf(1.0, distance / 3.0) * exp(-(age - lower_at) / 320.0) * sin((age - lower_at) * 0.012) if age >= lower_at else 0.0
	var fade := 1.0 - smooth(win(age, lower_at + 200.0, 500.0))
	return clampf((driven + settle) * fade, -MAX_SWING, MAX_SWING)


## How much of the pod the AFC has printed (0..1, bottom-up).
func pod_printed(age: float) -> float:
	return smooth(win(age, 0.0, hoist_at * 0.9))


## The pod's bottom centre.
func pod_position(age: float) -> Vector3:
	if age < hoist_at:
		return Vector3(from_x, CHAMBER_Y, from_z)
	if age < cruise_at:
		return Vector3(from_x, CHAMBER_Y + (AFC_HOVER_Y - HANG - CHAMBER_Y) * smooth(win(age, hoist_at, HOIST_MS)), from_z)
	if age >= touchdown_at:
		return Vector3.ZERO
	var p := drone_position(age)
	var swing := pod_swing(age)
	var reach := SLING + BODY_HEIGHT
	var f := _forward()
	p.x -= f.x * sin(swing) * reach
	p.z -= f.y * sin(swing) * reach
	p.y -= BELLY + cos(swing) * reach
	if age >= lower_at:
		p.y *= 1.0 - smooth(win(age, lower_at, LOWER_MS))
	return p


func _forward() -> Vector2:
	return Vector2(-from_x / distance, -from_z / distance) if distance > 1e-6 else Vector2.ZERO


## The bottom of the winch line, or null when it is reeled in.
func line_end(age: float) -> Variant:
	if age < 200.0 or age >= return_at:
		return null
	var p := drone_position(age)
	var hook_y := p.y - BELLY
	if age < hoist_at:
		p.y = hook_y - (hook_y - CHAMBER_Y - BODY_HEIGHT) * smooth(win(age, 200.0, hoist_at - 200.0))
		return p
	if age < touchdown_at:
		var q := pod_position(age)
		var swing := pod_swing(age)
		var f := _forward()
		q.x += f.x * sin(swing) * BODY_HEIGHT
		q.z += f.y * sin(swing) * BODY_HEIGHT
		q.y += cos(swing) * BODY_HEIGHT
		return q
	var reel := smooth(win(age, touchdown_at, RELEASE_MS))
	return Vector3(0, BODY_HEIGHT + (hook_y - BODY_HEIGHT) * reel, 0)


## The parts stack waits empty while its pod is on the way.
func crates_delivered(age: float) -> bool:
	return age >= touchdown_at + CRATES_REVEAL_MS
