class_name MarchTruth
extends RefCounted
## What the March and attack sheets check before Go, ported from
## client-march-sheet-truth.ts: why Go is held, the march's whole draw on the
## pool, and Integrity once the captured tiles are ours. Estimates for the
## sheet only; the server still validates every order.

const NO_LAND_ROUTE := "No land route (water)"
const ODDS_UNKNOWN := "Odds unknown without a route"
## Unscouted ground is judged by the season's own terrain, which can differ from the live map, so the player may still send.
const SEND_ANYWAY := "Send anyway"
const INTEGRITY_WARN_DROP_PCT := 5.0
const MIN_GARRISON_SHARE := 0.1
const UNGARRISONED_PENALTY := 0.3


## marchGoGate: {reason, override}, or {} when Go is free. `steps` < 0: no route.
static func go_gate(steps: int) -> Dictionary:
	return {"reason": NO_LAND_ROUTE, "override": SEND_ANYWAY} if steps < 0 else {}


## marchPoolNeed: the flag's top-up to the commitment plus the claims on the way.
static func pool_need(commit: float, held: float, claim_prices: Array) -> int:
	var need := maxi(0, int(ceil(commit - held)))
	for price: float in claim_prices:
		need += int(ceil(price))
	return need


## marchPoolLine: `pool` < 0 means unknown.
static func pool_line(need: int, pool: float) -> String:
	if pool < 0.0:
		return ""
	var line := "Needs ~%s MP · pool %s" % [_grouped(need), _grouped(int(floor(pool)))]
	return line + " · may stop short" if need > pool else line


static func _grouped(value: int) -> String:
	var digits := str(value)
	var out := ""
	while digits.length() > 3:
		out = "," + digits.right(3) + out
		digits = digits.left(digits.length() - 3)
	return digits + out


## empireIntegrity as a percentage: the shape less the penalty for too little garrisoned land.
static func integrity_pct(owned: int, open: float, garrisoned: int) -> float:
	var share := clampf(float(garrisoned) / owned, 0.0, 1.0) if owned > 0 else 0.0
	var penalty := UNGARRISONED_PENALTY * maxf(0.0, MIN_GARRISON_SHARE - share) / MIN_GARRISON_SHARE if owned > 0 else 0.0
	return maxf(0.0, HudPanelIntegrity.shape_score(maxi(1, owned), open) - penalty) * 100.0


## The captured points not ours yet, each once, as {Vector2i: true}.
static func _gained(shape: HudPanelIntegrityShape, captured: Array) -> Dictionary:
	var out := {}
	for point: Vector2i in captured:
		if not shape.owned_at(point.x, point.y):
			out[Vector2i(posmod(point.x, shape.world.width), posmod(point.y, shape.world.height))] = true
	return out


## openSidesDelta: sides opened less sides closed by owning `captured` too.
static func open_sides_delta(shape: HudPanelIntegrityShape, captured: Array) -> int:
	var gained := _gained(shape, captured)
	var delta := 0
	for point: Vector2i in gained:
		for side: Array in HudPanelIntegrityShape.SIDES:
			var next := Vector2i(posmod(point.x + int(side[1]), shape.world.width), posmod(point.y + int(side[2]), shape.world.height))
			if gained.has(next):
				continue
			if shape.owned_at(next.x, next.y):
				delta -= 1
			elif not HudPanelIntegrityShape.blocks(shape.terrain_at(next.x, next.y)):
				delta += 1
	return delta


## integrityAfterCaptureLine: "Integrity 89% → 74%" when owning `captured`
## would drop it by 5 points or more, else "". `player` carries the server's
## T, Es, Ts and integrityPct.
static func integrity_line(player: Dictionary, shape: HudPanelIntegrityShape, captured: Array) -> String:
	if not (player.has("T") and player.has("Es") and player.has("Ts")):
		return ""
	var added := _gained(shape, captured).size()
	if added == 0:
		return ""
	var owned := int(player["T"])
	var open := float(player["Es"])
	var garrisoned := int(player["Ts"])
	var before := integrity_pct(owned, open, garrisoned)
	var after := integrity_pct(owned + added, maxf(0.0, open + open_sides_delta(shape, captured)), garrisoned)
	var told: Variant = player.get("integrityPct")
	var current := float(told) if told is float or told is int else before
	var next := clampf(current + after - before, 0.0, 100.0)
	if current - next < INTEGRITY_WARN_DROP_PCT:
		return ""
	return "Integrity %d%% → %d%%" % [roundi(current), roundi(next)]
