class_name MarchTally
extends RefCounted
## One march's running totals and the words that close it, ported from
## client-march-tally.ts and client-march-summary.ts; also the lost AFC's
## title (client-afc-lost-alert.ts). OrdersMarchResults feeds it.

const STRIKE_PREFIX := "territory-auto:muster-march:"
const NOWHERE := Vector2i(-1, -1)
const AFC_REPLACEMENT := "Your last AFC was captured. A new one costs %d coin: tap any empty tile in your territory and choose Call down replacement AFC." % OrdersSelectRows.AFC_REPLACEMENT_COST

var target := NOWHERE
var won := 0
## The tiles won, to tell at the end which can be garrisoned.
var won_spots: Array[Vector2i] = []
var lost := 0
var spent := 0.0
var towns := 0
var afcs := 0
## Where a strike took a camp or an AFC, and the words for it ("Camp taken · +35 coin").
var prizes := {}
## A failed strike launched from the flag tile itself handed the flag over.
var flag_lost := false
var _strikes := {}


static func is_strike(command_id: Variant) -> bool:
	return command_id is String and String(command_id).begins_with(STRIKE_PREFIX)


static func point(value: Variant) -> Vector2i:
	return Vector2i(int(value["x"]), int(value["y"])) if value is Dictionary and value.has("x") and value.has("y") else NOWHERE


static func march_target(muster: Dictionary) -> Vector2i:
	return Vector2i(int(muster["targetX"]), int(muster["targetY"])) if muster.has("targetX") and muster.has("targetY") else NOWHERE


func saw_strikes() -> bool:
	return not _strikes.is_empty()


## tilesWon: the tiles the result hands us, the launch tile aside; one when it has no changes list.
static func tiles_won(body: Dictionary, me: String) -> Array[Vector2i]:
	if not (body.get("changes") is Array):
		return [point(body.get("target"))]
	var origin := point(body.get("origin"))
	var out: Array[Vector2i] = []
	for change: Variant in body["changes"]:
		if change is Dictionary and point(change) != NOWHERE and point(change) != origin and String(change.get("ownerId", "")) == me:
			out.append(point(change))
	return out


## combatResultLostOrigin.
static func lost_origin(body: Dictionary) -> bool:
	var origin := point(body.get("origin"))
	if bool(body.get("attackerWon", false)) or origin == NOWHERE or not (body.get("changes") is Array):
		return false
	return body["changes"].any(func(change: Variant) -> bool: return point(change) == origin)


## recordMarchStrike: one COMBAT_RESULT; a resent one counts once. `before` is the target tile as it stood.
func add(body: Dictionary, me: String, flag: Vector2i, before: Dictionary, prize := "") -> void:
	var id := String(body.get("commandId", ""))
	if _strikes.has(id):
		return
	_strikes[id] = true
	if bool(body.get("attackerWon", false)):
		var took := tiles_won(body, me)
		won += took.size()
		won_spots.append_array(took)
		if prize != "":
			prizes[point(body.get("target"))] = prize
		if before.get("town") is Dictionary and String(before.get("ownerId", "")) != me:
			towns += 1
		var afc: Variant = before.get("afc")
		if afc is Dictionary and String(afc.get("ownerId", "")) != me:
			afcs += 1
	if lost_origin(body):
		lost += 1
		flag_lost = flag_lost or point(body.get("origin")) == flag
	var delta: Variant = body.get("manpowerDelta")
	if (delta is float or delta is int) and float(delta) < 0.0:
		spent -= float(delta)


static func _plural(count: int, one: String) -> String:
	return "%d %s%s" % [count, one, "" if count == 1 else "s"]


## worthText: one point a tile in the standings, but only once garrisoned.
func _worth(tiles: int) -> String:
	return "+%d score once garrisoned" % tiles


## garrisonableWon: the tiles won that no rival's reach still holds, less the land lost on the way. `held` says whether one does.
func garrisonable(held: Callable) -> int:
	var blocked := {}
	for spot: Vector2i in won_spots:
		if spot != NOWHERE and held.call(spot):
			blocked[spot] = true
	return maxi(0, won - blocked.size() - lost)


func _parts(worth: int) -> PackedStringArray:
	var parts := PackedStringArray(["+" + _plural(won, "tile")])
	if towns > 0:
		parts.append(_plural(towns, "town") + " taken")
	if afcs > 0:
		parts.append(_plural(afcs, "AFC") + " taken")
	if lost > 0:
		parts.append(_plural(lost, "tile") + " lost")
	parts.append("−%d manpower" % roundi(spent))
	if worth > 0:
		parts.append(_worth(worth))
	return parts


## marchSummaryFor: {title, detail, label, bad, focus}. `end` is "reached",
## "stopped", "flag_lost" or "ended"; without strikes seen there are no numbers.
func summary(flag: Vector2i, aim: Vector2i, end: String, garrison := -1) -> Dictionary:
	var worth := maxi(0, won - lost) if garrison < 0 else garrison
	var spot := "(%d, %d)" % [aim.x, aim.y] if aim != NOWHERE else "its target"
	var title := "March ended"
	var lead := ""
	var label := "March ended"
	match end:
		"reached":
			title = "March complete"
			lead = "Took %s." % spot
			label = "March reached"
		"stopped":
			title = "March stopped short"
			lead = "Couldn't reach %s." % spot
			label = "Stopped short"
		"flag_lost":
			title = "Lost your flag at (%d, %d)" % [flag.x, flag.y]
			lead = "Its march on %s is over." % spot
			label = "Flag lost"
	var totals := ""
	if saw_strikes():
		totals = " · ".join(_parts(worth))
		# What was won comes first: this marker replaces the last fight's own on that tile.
		var prize := String(prizes.get(aim, "")) if end == "reached" else ""
		var took := "+%s, −%d MP" % [_plural(won, "tile"), roundi(spent)]
		label = "%s · %s" % [prize, took] if prize != "" else "March: %s%s" % [took, " · " + _worth(worth) if worth > 0 else ""]
	return {
		"title": title, "detail": " ".join([lead, totals].filter(func(part: String) -> bool: return part != "")),
		"label": label, "bad": end in ["stopped", "flag_lost"] or lost > 0,
		"focus": aim if end == "reached" and aim != NOWHERE else flag,
	}


## lostAfcTitle.
static func lost_afc_title(spots: Array) -> String:
	if spots.is_empty():
		return ""
	var words := PackedStringArray(spots.map(func(at: Vector2i) -> String: return "(%d, %d)" % [at.x, at.y]))
	if words.size() == 1:
		return "Lost your AFC at %s" % words[0]
	if words.size() <= 3:
		return "Lost your AFCs at %s" % ", ".join(words)
	return "Lost your AFCs at %s and %d more" % [words[0], words.size() - 1]
