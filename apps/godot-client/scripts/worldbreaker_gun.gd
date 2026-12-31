class_name WorldbreakerGun
extends RefCounted
## How the Worldbreaker's gun moves through a shot (owner, 2026-12-26: the
## whole cannon must kick from the recoil and the shot fly out of it). Pure
## maths on WorldbreakerTimeline; FxWorldbreakerGun draws it and
## FxRecipeSiegeCharge hangs its fire and smoke on the same muzzle.
##
##   0 .. AIMED     the carriage swings round to the target, the barrel rises.
##   .. CHARGE      it holds, trembling harder as the charge builds.
##   CHARGE         it fires: the barrel slams back along its bed, the whole
##                  gun is shoved backward and rears up on its rear edge, then
##                  rocks to rest while the barrel runs slowly home.
##   REST .. END    it swings back to how the map draws it.
##
## Distances are in the model's own units (one tile at scale 1); yaw 0 points
## the barrel along +z, as the model is built.

const FIRE_MS := WorldbreakerTimeline.CHARGE_MS
const AIMED_MS := 1300.0
const REST_MS := WorldbreakerTimeline.IMPACT_MS + 2200.0
const END_MS := REST_MS + 1600.0
## The barrel's axis as built: its height over the ground at the trunnions, and its slope (monument-siege.ts).
const TRUNNION := Vector3(0.0, 0.427, -0.035)
const REST_PITCH := 0.5028
const AIM_PITCH := 0.75
## The bed jacks the barrel up as it rises, so its breech clears the turntable.
const JACK := 0.1
## Trunnions to muzzle, along the barrel.
const MUZZLE_REACH := 0.41
const SLIDE := 0.22
const SHOVE := 0.2
const ROCK := 0.36
const TREMBLE := 0.006
## The edge the gun rears up on.
const HEEL := 0.3
## A target within this many tiles is hit by an arc drawn all the way.
const ARC_REACH := 20.0
## Beyond it the shell leaves at this speed (tiles a second) and is lost in the sky.
const SKY_SPEED := 13.0
const SKY_DROP := 3.0


static func _ease(t: float) -> float:
	var x := clampf(t, 0.0, 1.0)
	return x * x * (3.0 - 2.0 * x)


## 0 as the map draws the gun, 1 aimed at the target.
static func aim_at(age_ms: float) -> float:
	if age_ms < REST_MS:
		return _ease((age_ms - 100.0) / (AIMED_MS - 100.0))
	return 1.0 - _ease((age_ms - REST_MS) / (END_MS - REST_MS))


## How far the barrel has slid back into its bed.
static func slide_at(age_ms: float) -> float:
	var since := age_ms - FIRE_MS
	if since <= 0.0:
		return 0.0
	if since < 60.0:
		return SLIDE * sin(since / 60.0 * PI * 0.5)
	return SLIDE * (1.0 - _ease((since - 420.0) / 1500.0))


## How far the whole gun has been shoved backward.
static func shove_at(age_ms: float) -> float:
	var since := age_ms - FIRE_MS
	if since <= 0.0:
		return 0.0
	if since < 90.0:
		return SHOVE * sin(since / 90.0 * PI * 0.5)
	return SHOVE * (1.0 - _ease((since - 500.0) / 1300.0))


## The gun's rocking, in radians: positive rears its muzzle up.
static func rock_at(age_ms: float) -> float:
	var since := (age_ms - FIRE_MS) / 1000.0
	if since <= 0.0 or since > 2.2:
		return 0.0
	return ROCK * 1.4 * exp(-3.0 * since) * sin(TAU * 1.5 * since) * (1.0 - _ease((since - 1.6) / 0.6))


static func yaw_to(offset: Vector2) -> float:
	return 0.0 if offset == Vector2.ZERO else atan2(offset.x, offset.y)


## The whole gun's push and rocking (footing and all), for a gun aimed at `yaw`.
static func body(age_ms: float, yaw: float) -> Transform3D:
	var forward := Vector3(sin(yaw), 0.0, cos(yaw))
	var charge := clampf(age_ms / FIRE_MS, 0.0, 1.0) if age_ms < FIRE_MS else 0.0
	var shake := Vector3(sin(age_ms * 0.31), 0.0, cos(age_ms * 0.27)) * TREMBLE * charge * charge
	var rock := rock_at(age_ms)
	var heel := forward * (-HEEL if rock > 0.0 else HEEL)
	var tilt := Basis(Vector3.UP.cross(forward), -rock)
	return Transform3D(tilt, heel - tilt * heel - forward * shove_at(age_ms) + shake)


static func carriage(age_ms: float, yaw: float) -> Transform3D:
	return Transform3D(Basis(Vector3.UP, wrapf(yaw, -PI, PI) * aim_at(age_ms)), Vector3.ZERO)


## The barrel within the carriage.
static func barrel(age_ms: float) -> Transform3D:
	var aim := aim_at(age_ms)
	var pitch := lerpf(REST_PITCH, AIM_PITCH, aim)
	var turn := Basis(Vector3.RIGHT, REST_PITCH - pitch)
	var along := Vector3(0.0, sin(pitch), cos(pitch))
	return Transform3D(turn, TRUNNION - turn * TRUNNION + Vector3.UP * JACK * aim - along * slide_at(age_ms))


## [mouth of the barrel, direction it points] in the gun's own space.
static func muzzle(age_ms: float, yaw: float) -> Array:
	var pose := body(age_ms, yaw) * carriage(age_ms, yaw) * barrel(age_ms)
	var along := Vector3(0.0, sin(REST_PITCH), cos(REST_PITCH))
	return [pose * (TRUNNION + along * MUZZLE_REACH), (pose.basis * along).normalized()]


## The shell's flight as {from, velocity, drop, seconds, arc}, relative to the
## gun's ground point in tiles: `to` is the target's ground point. A near shell
## leaves along the barrel and lands on the target as the blast goes off; a far
## one is lost in the sky, and comes down on the target in FxRecipeSiegeStrike.
## `arc` false sends a near one up too, when that fall is already on its way.
static func flight(to: Vector3, scale := 1.0, arc := true) -> Dictionary:
	var yaw := yaw_to(Vector2(to.x, to.z))
	var mouth: Array = muzzle(FIRE_MS, yaw)
	var from: Vector3 = mouth[0] * scale
	var along: Vector3 = mouth[1]
	var seconds := WorldbreakerTimeline.FLIGHT_SEC
	var level := Vector2(to.x - from.x, to.z - from.z).length()
	if level > ARC_REACH or not arc:
		return {"from": from, "velocity": along * SKY_SPEED, "drop": SKY_DROP, "seconds": seconds, "arc": false}
	var speed := level / seconds / maxf(0.01, Vector2(along.x, along.z).length())
	var velocity := along * speed
	var drop := 2.0 * (from.y - to.y + velocity.y * seconds) / (seconds * seconds)
	return {"from": from, "velocity": velocity, "drop": drop, "seconds": seconds, "arc": true}


## Where the shell is `sec` after firing, in the flight's space.
static func shell_at(shot: Dictionary, sec: float) -> Vector3:
	return (shot["from"] as Vector3) + (shot["velocity"] as Vector3) * sec + Vector3.DOWN * float(shot["drop"]) * 0.5 * sec * sec


static func shell_heading(shot: Dictionary, sec: float) -> Vector3:
	return ((shot["velocity"] as Vector3) + Vector3.DOWN * float(shot["drop"]) * sec).normalized()
