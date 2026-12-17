class_name CombatMapMarinePose
extends RefCounted
## Pose math for the pop-up marine squads (client-map-3d-popup-marine/
## popup-marine-timeline.ts, popup-marine-garrison.ts): cover -> advance ->
## firefight -> rout, staged from the server's already-known outcome. Pure:
## a pose is a function of (fight, side, marine, time), so every client shows
## the same fight. A pose is {stance ("stand"/"kneel"/"run"/"dead"), at
## (tile-local Vector2, clamped to the tile), yaw, scale, flash}.

const LINEUP_MS := 2500.0
const MARCH_MS := 900.0
const APPROACH_MS := LINEUP_MS + MARCH_MS
const CLASH_MS := 1300.0
const ROUT_MS := 950.0
const DEATH_FALL_MS := 900.0
const MARINES_PER_SIDE := 7
const WINNER_DEATHS := 1
const LOSER_DEATHS := 2
const TILE_LOCAL_MAX := 0.46
const MODEL_SCALE := 3.5
const SAFE_HALF_WIDTH := 0.85 * TILE_LOCAL_MAX
const SPACING := 2.0 * SAFE_HALF_WIDTH / (MARINES_PER_SIDE - 1)
const FIRING_LINE := 0.024 * MODEL_SCALE
const STOP_SPREAD := SAFE_HALF_WIDTH - FIRING_LINE
const KNEEL_SHARE := 0.4
const ROUT_SETTLE_T := 0.15
const FLASH_HALF_WIDTH := 0.025
const GARRISON_FADE_MS := 600.0
const GARRISON_FWD := 0.3
const TWO32 := 4294967296.0


## JavaScript's ToInt32 of a double.
static func _i32(x: float) -> int:
	var m := fmod(x, TWO32)
	if m < 0.0:
		m += TWO32
	if m >= 2147483648.0:
		m -= TWO32
	return int(m)


## hash01, with JavaScript's double products and int32 shifts.
static func hash01(a: int, b: int, salt: int) -> float:
	var h := _i32(a * 374761393.0) ^ _i32(b * 668265263.0) ^ _i32(salt * 15485863.0)
	h = _i32(h)
	h = _i32(float((h >> 16) ^ h) * 73244475.0)
	h = _i32(float((h >> 16) ^ h) * 73244475.0)
	h = (h >> 16) ^ h
	return float(h & 0xFFFFFFFF) / 4294967295.0


static func kit(seed: int, side: int, i: int) -> Dictionary:
	var s := seed * 31 + i
	return {
		"offset": hash01(s, side, 3) * 0.22,
		"perp": (i - (MARINES_PER_SIDE - 1) / 2.0) * SPACING + (hash01(s, side, 0) - 0.5) * 0.01,
		"stop": FIRING_LINE + hash01(s, side, 60) * STOP_SPREAD,
		"kneels": hash01(s, side, 61) < KNEEL_SHARE,
		"fire": [0.08 + hash01(s, side, 40) * 0.18, 0.4 + hash01(s, side, 41) * 0.2, 0.72 + hash01(s, side, 42) * 0.2],
	}


## dyingIndicesFor: the marines with the lowest death rolls fall.
static func dying(seed: int, side: int, winning: bool) -> Array[int]:
	var ranked: Array = []
	for i in MARINES_PER_SIDE:
		ranked.append([hash01(seed * 31 + i, side, 23), i])
	ranked.sort_custom(func(a: Array, b: Array) -> bool: return a[0] < b[0])
	var out: Array[int] = []
	for entry: Array in ranked.slice(0, WINNER_DEATHS if winning else LOSER_DEATHS):
		out.append(int(entry[1]))
	return out


static func flash_at(k: Dictionary, t: float) -> float:
	var best := 0.0
	for at: float in k["fire"]:
		var d := absf(t - at) / FLASH_HALF_WIDTH
		if d < 1.0:
			best = maxf(best, 1.0 - d)
	return best


static func _pose(stance: String, at: Vector2, yaw: float, scale := 1.0, flash := 0.0, fall := 0.0) -> Dictionary:
	return {"stance": stance, "at": Vector2(clampf(at.x, -TILE_LOCAL_MAX, TILE_LOCAL_MAX), clampf(at.y, -TILE_LOCAL_MAX, TILE_LOCAL_MAX)), "yaw": yaw, "scale": scale, "flash": flash, "fall": fall}


## One marine of a fight. `fight`: {seed, start, clash, won (attacker won; absent
## while it is still a skirmish)}; `u` the unit direction attacker -> target;
## side 0 attacks, 1 defends.
static func battle(fight: Dictionary, side: int, i: int, now: float, u: Vector2) -> Dictionary:
	var seed: int = fight["seed"]
	var k := kit(seed, side, i)
	var fwd := u if side == 0 else -u
	var perp := Vector2(-u.y, u.x)
	var entry := -u * 0.46 if side == 0 else u * 0.46
	var yaw := atan2(fwd.x, fwd.y)
	var stance := "kneel" if bool(k["kneels"]) else "stand"
	var lineup: Vector2 = entry + perp * float(k["perp"])
	var start: float = fight["start"]
	if now < start + LINEUP_MS:
		var t := clampf((now - start) / LINEUP_MS, 0.0, 1.0)
		return _pose(stance, lineup, yaw, clampf((t - float(k["offset"]) * 0.6) / 0.25, 0.0, 1.0))
	var firing: Vector2 = perp * float(k["perp"]) - fwd * float(k["stop"])
	var clash: float = fight["clash"]
	if now < clash or not fight.has("won"):
		var march := clampf((now - start - LINEUP_MS) / MARCH_MS, 0.0, 1.0)
		var local := clampf((march - float(k["offset"])) / (0.7 - float(k["offset"])), 0.0, 1.0)
		if local < 1.0:
			return _pose("run" if local > 0.0 else stance, lineup.lerp(firing, local), yaw)
		# A skirmish waiting on its resolution trades fire in a loop, nobody falls.
		var cycle := fmod(now - start - APPROACH_MS, CLASH_MS * 2.0) / CLASH_MS
		return _pose(stance, firing, yaw, 1.0, flash_at(k, cycle) if cycle < 1.0 else 0.0)
	var won: bool = fight["won"]
	var winning := won if side == 0 else not won
	var death_ms := hash01(seed * 31 + i, side, 29) * CLASH_MS
	var falls := dying(seed, side, winning).has(i)
	var clash_end := clash + CLASH_MS
	if now < clash_end:
		var elapsed := now - clash
		if falls and elapsed >= death_ms:
			return _pose("dead", firing, yaw, 1.0, 0.0, clampf((elapsed - death_ms) / DEATH_FALL_MS, 0.0, 1.0))
		return _pose(stance, firing, yaw, 1.0, flash_at(k, elapsed / CLASH_MS))
	if falls:
		return _pose("dead", firing, yaw, 1.0, 0.0, 1.0)
	var rout_t := clampf((now - clash_end) / ROUT_MS, 0.0, 1.0)
	var settle := clampf(rout_t / ROUT_SETTLE_T, 0.0, 1.0)
	var to: Vector2
	if winning:
		to = fwd * (rout_t * 0.3) + perp * float(k["perp"])
	else:
		to = entry - fwd * (rout_t * 0.5) + perp * float(k["perp"]) * (1.0 + rout_t * 1.4)
	return _pose("run", firing.lerp(to, settle), yaw if winning else yaw + PI, 1.0 if winning else 1.0 - rout_t * 0.15)


## A garrison marine: the capturing squad's survivors standing where the
## winners' push ended, fading over the hold's last 600 ms.
static func garrison(seed: int, i: int, now: float, ends: float, fwd: Vector2) -> Dictionary:
	var yaw := atan2(fwd.x, fwd.y)
	if dying(seed, 0, true).has(i):
		return _pose("stand", Vector2.ZERO, yaw, 0.0)
	var k := kit(seed, 0, i)
	var perp := Vector2(-fwd.y, fwd.x)
	return _pose("kneel" if bool(k["kneels"]) else "stand", fwd * GARRISON_FWD + perp * float(k["perp"]), yaw, clampf((ends - now) / GARRISON_FADE_MS, 0.0, 1.0))
