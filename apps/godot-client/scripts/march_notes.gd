class_name MarchNotes
extends RefCounted
## The notes under the March sheet's slider, ported from
## client-arrow-gesture-confirm-sheet.ts marchSheetNote (and its claim-cost
## line, client-march-claim-cost.ts): nearby-war growth, the launch-tile risk,
## then the flag's fill time and overfill, each only when it applies.

const CERTAIN_WIN_CHANCE := 0.9995
const MUSTER_BASE_RATE_PER_MIN := 180.0
const MUSTER_FULL_RESERVE_MINUTES := 20.0
const MUSTER_RESERVE_STEP := 1000.0
const FILL_WHILE_ATTACKABLE := "can be attacked while filling"
const NEARBY_WAR_RADIUS := 10
const NEARBY_WAR_PAUSE_HOURS := 1
const MAX_FIGHT_TILES := 20
const MARCH_LAUNCH_TILE_RISK := "Each fight beaten back loses the tile it launched from · forts prevent it"
## AFC_BASTION "Citadel Reserves": towns keep growing through nearby fighting.
const CITADEL_RESERVES := "afc-bastion-1"


## tilesAlongLine: Bresenham, both ends included.
static func tiles_along_line(x0: int, y0: int, x1: int, y1: int) -> Array:
	var points: Array = []
	var x := x0
	var y := y0
	var dx := absi(x1 - x0)
	var dy := -absi(y1 - y0)
	var sx := 1 if x0 < x1 else -1
	var sy := 1 if y0 < y1 else -1
	var err := dx + dy
	while true:
		points.append(Vector2i(x, y))
		if x == x1 and y == y1:
			break
		var e2 := 2 * err
		if e2 >= dy:
			err += dy
			x += sx
		if e2 <= dx:
			err += dx
			y += sy
	return points


## enemyTilesAlongLine: the enemy-owned tiles the arrow crosses (never the
## origin), at most 20. `owner_at`: Callable(x, y) -> ownerId or "".
static func fight_tiles(origin: Vector2i, target: Vector2i, me: String, owner_at: Callable) -> Array:
	var found: Array = []
	for point: Vector2i in tiles_along_line(origin.x, origin.y, target.x, target.y):
		if point == origin:
			continue
		if found.size() >= MAX_FIGHT_TILES:
			break
		var owner := String(owner_at.call(point.x, point.y))
		if owner == "" or owner == me:
			continue
		found.append(point)
	return found


## nearbyWarGrowthLine: own garrisoned towns within 10 (raw coordinates, no wrap) of a fight point.
static func growth_line(towns: Array, points: Array, grows_through_war: bool) -> String:
	if grows_through_war:
		return ""
	var count := 0
	for town: Vector2i in towns:
		for point: Vector2i in points:
			if absi(town.x - point.x) <= NEARBY_WAR_RADIUS and absi(town.y - point.y) <= NEARBY_WAR_RADIUS:
				count += 1
				break
	if count == 0:
		return ""
	return "May pause growth %dh in %s" % [NEARBY_WAR_PAUSE_HOURS, "1 of your towns" if count == 1 else "%d of your towns" % count]


## musterFlagCap / musterCapLevelToFit / marchFlagFill, with the 10% share and 150 floor.
static func flag_cap_at(manpower_cap: float, cap_level: float) -> float:
	var share := manpower_cap * OrdersState.FLAG_CAP_SHARE
	return minf(maxf(OrdersState.FLAG_CAP_FLOOR, share) + cap_level * share, manpower_cap)


static func flag_fill(manpower_cap: float, cap_level: float, commit: float) -> int:
	var level := cap_level
	var target := minf(commit, manpower_cap)
	if flag_cap_at(manpower_cap, level) < target:
		var share := manpower_cap * OrdersState.FLAG_CAP_SHARE
		if share > 0.0:
			var base := maxf(OrdersState.FLAG_CAP_FLOOR, share)
			var fit := maxf(level, ceil((target - base) / share - 1e-9))
			level = fit if flag_cap_at(manpower_cap, fit) >= target else fit + 1.0
	return int(floor(flag_cap_at(manpower_cap, level)))


## marchFlagFillNote.
static func overfill_line(manpower_cap: float, cap_level: float, commit: float) -> String:
	if manpower_cap <= 0.0:
		return ""
	var fill := flag_fill(manpower_cap, cap_level, commit)
	return "The flag fills to %d and keeps what the strike doesn't use for fights and claims on the way." % fill if float(fill) > commit else ""


## musterFillRatePerMin: what all of a House's flags draw together, from its manpower cap or pool, whichever is larger.
static func base_rate(manpower_cap: float, pool: float) -> float:
	var reserve := floorf(maxf(maxf(manpower_cap, pool), 0.0) / MUSTER_RESERVE_STEP) * MUSTER_RESERVE_STEP
	return maxf(MUSTER_BASE_RATE_PER_MIN, reserve / MUSTER_FULL_RESERVE_MINUTES)


## fillDurationText.
static func duration_text(minutes: int) -> String:
	if minutes < 1:
		return "<1m"
	if minutes < 60:
		return "%dm" % minutes
	return "%dh %dm" % [minutes / 60, minutes % 60] if minutes % 60 > 0 else "%dh" % (minutes / 60)


## musterFillNote: `pool` < 0 means unknown (infinite).
static func fill_line(shortfall: float, rate_per_min: float, pool: float) -> String:
	if shortfall <= 0.0:
		return ""
	if not (rate_per_min > 0.0) or (pool >= 0.0 and pool < shortfall):
		return "Flag waits for manpower · %s" % FILL_WHILE_ATTACKABLE
	return "Flag fills in ~%s · %s" % [duration_text(int(ceil(shortfall / rate_per_min))), FILL_WHILE_ATTACKABLE]


## marchTravel (client-march-time.ts): [kind, seconds sailed from the flag] for each tile of the march's route, the target last.
## `owner_at` (x, y) gives a tile's owner id.
static func travel(origin: Vector2i, way: Array, me: String, owner_at: Callable, size: Vector2i) -> Array:
	var from := origin
	var sailed := 0.0
	var out: Array = []
	for at: Vector2i in way:
		var step := maxi(absi(_delta(from.x, at.x, size.x)), absi(_delta(from.y, at.y, size.y)))
		if step > 1:  # a dock lane or an Aether Bridge
			sailed += clampf(step * 0.75, 4.0, 30.0)  # MUSTER_SAIL_MS_PER_TILE, MUSTER_SAIL_MIN_MS, MUSTER_SAIL_MAX_MS
		from = at
		var owner := String(owner_at.call(at.x, at.y))
		out.append(["CLAIM" if owner == "" else "OWN" if owner == me else "FIGHT", minf(sailed, 30.0)])
	return out


## marchTravelMs, in minutes.
static func travel_minutes(route: Array) -> float:
	var seconds := 0.0
	for n in route.size():
		var there := minf(n + 1, 15) * 2.0 + float(route[n][1])  # MUSTER_TRANSIT_MAX_TILES, MUSTER_TRANSIT_MS_PER_TILE
		if route[n][0] == "FIGHT":
			seconds += 15.0 + there  # COMBAT_LOCK_MS
		elif route[n][0] == "CLAIM":
			seconds += maxf(23.0, 7.5 + there)  # CLAIM_PACE_MS, FRONTIER_CLAIM_MS
	return seconds / 60.0


## marchStrikeMs, in minutes.
static func strike_minutes(fill_minutes: float, route: Array) -> float:
	var crossing := travel_minutes(route)
	var fights := route.filter(func(step: Array) -> bool: return step[0] == "FIGHT").size()
	return crossing + fill_minutes if fights > 1 else maxf(crossing, fill_minutes)


## marchStrikeNote.
static func strike_line(fill_minutes: float, route: Array) -> String:
	var total := strike_minutes(fill_minutes, route)
	return "Strikes in ~%s, %d %s away%s" % [duration_text(int(ceil(total))), route.size(), "tile" if route.size() == 1 else "tiles", " · " + FILL_WHILE_ATTACKABLE if fill_minutes > 0.0 else ""]


## marchSheetNote. `origin_muster`: the flag tile's muster dictionary ({} when none).
## `server_chance`: the march preview's base odds, or -1 while they load.
static func sheet_note(me: String, origin_muster: Dictionary, commit: float, pool: float, manpower_cap: float, target_owner: String, server_chance: float, growth: String, stakes := "", fights_on_the_way := false, route := []) -> String:
	var mine := String(origin_muster.get("ownerId", "")) == me
	var held := float(origin_muster.get("amount", 0)) if mine else 0.0
	var fill := fill_line(commit - held, float(origin_muster.get("ratePerMin", base_rate(manpower_cap, pool))), pool)
	var rate := float(origin_muster.get("ratePerMin", base_rate(manpower_cap, pool)))
	var when := fill
	if not route.is_empty() and (commit <= held or (rate > 0.0 and (pool < 0.0 or pool >= commit - held))):
		when = strike_line(maxf(0.0, commit - held) / maxf(rate, 0.001), route)
	# An empty target can still have rival land in front of it.
	var risky := fights_on_the_way or (target_owner != "" and target_owner != me and (server_chance < 0.0 or server_chance < CERTAIN_WIN_CHANCE))
	var overfill := overfill_line(manpower_cap, float(origin_muster.get("capLevel", 0)) if mine else 0.0, commit) if fill != "" else ""
	return AttackSheetNotes.compose([], [MARCH_LAUNCH_TILE_RISK + stakes if risky else ""], [when, overfill, growth])


## marchClaimCostNote: " · about 9 tiles to claim on the way: ~140 more manpower (10–25 each)".
static func claim_line(prices: Array, no_claim_price: float) -> String:
	if prices.is_empty():
		return " · each tile claimed on the way costs %d more manpower" % int(ceil(no_claim_price)) if no_claim_price > 0.0 else ""
	var total := 0
	var low := 1 << 30
	var high := 0
	for price: float in prices:
		var each := int(ceil(price))
		total += each
		low = mini(low, each)
		high = maxi(high, each)
	var each_text := "%d each" % low if low == high else "%d–%d each" % [low, high]
	return " · about %d %s to claim on the way: ~%d more manpower (%s)" % [prices.size(), "tile" if prices.size() == 1 else "tiles", total, each_text]


## straightLine (JS Math.round: halves go up): the ruler line to a target no known land route reaches, the target included.
static func straight_line(origin: Vector2i, target: Vector2i, size: Vector2i) -> Array:
	var way := Vector2i(_delta(origin.x, target.x, size.x), _delta(origin.y, target.y, size.y))
	var steps := maxi(absi(way.x), absi(way.y))
	return range(1, steps + 1).map(func(i: int) -> Vector2i:
		return Vector2i(posmod(origin.x + int(floor(float(way.x * i) / steps + 0.5)), size.x), posmod(origin.y + int(floor(float(way.y * i) / steps + 0.5)), size.y)))


## marchClaimTilesOnRoute: the unowned land of `way`, a march's route (an unowned target included), one tile a step.
## Unseen ground counts as land unless `sea_at` (x, y) says the season's terrain is sea there.
static func claim_tiles(way: Array, tile_at_xy: Callable, sea_at := Callable()) -> Array:
	return way.filter(func(at: Vector2i) -> bool:
		var tile: Dictionary = tile_at_xy.call(at.x, at.y)
		if tile.is_empty():
			return not (sea_at.is_valid() and bool(sea_at.call(at.x, at.y)))
		return String(tile.get("ownerId", "")) == "" and String(tile.get("terrain", "LAND")) == "LAND")


static func _delta(from: int, to: int, size: int) -> int:
	var d := posmod(to - from, size)
	return d - size if d > size / 2.0 else d
