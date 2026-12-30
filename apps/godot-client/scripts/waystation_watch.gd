class_name WaystationWatch
extends RefCounted
## When the Waystation Activated card shows (client-waystation-activation-
## detect.ts and -catchup.ts):
## - live: a tile delta carries a waystation activated by us, stamped within
##   the last 5 minutes (a consumed waystation re-sends its record forever);
##   one card per batch;
## - catch-up: a WAYSTATION_ACTIVATED event-log entry from a PLAYER_UPDATE,
##   if under 15 minutes old;
## - the login's event log is backfill: its activations are marked seen and
##   stay quiet.
## Each waystation shows once per player, remembered on disk (at most 500).

const LIVE_MAX_AGE_MS := 5 * 60000
const CATCHUP_MAX_AGE_MS := 15 * 60000
const MAX_STORED := 500
const FIND_WAIT_S := 3.0
## "Go there" shows the map: a card with something unread comes back after a look.
const LOOK_S := 4.0

var cards: FullscreenCards
var _seen: Array = []
var _seen_for := ""
## A card waiting for the popup gate (latest wins).
var _held := {}
## Looks found, by tile, waiting for that tile's card.
var _finds := {}


func _init(owner: FullscreenCards) -> void:
	cards = owner


## The login's event log, read before this watch was attached: backfill.
func seed() -> void:
	for entry: Variant in cards.session.player.get("eventLog", []):
		if entry is Dictionary and entry.get("type") == "WAYSTATION_ACTIVATED":
			_mark(int(entry.get("x", 0)), int(entry.get("y", 0)))


func take(type: String, body: Dictionary) -> void:
	match type:
		"COSMETIC_FOUND":
			_found(body)
		"INIT":
			# Raw arrives before the session reads INIT: wait for our id.
			var player: Dictionary = body.get("player", {})
			(func() -> void:
				for entry: Variant in player.get("eventLog", []):
					if entry is Dictionary and entry.get("type") == "WAYSTATION_ACTIVATED":
						_mark(int(entry.get("x", 0)), int(entry.get("y", 0)))).call_deferred()
		"PLAYER_UPDATE":
			for entry: Variant in body.get("eventLog", []):
				if entry is Dictionary and entry.get("type") == "WAYSTATION_ACTIVATED":
					_from_log(entry)
		"TILE_DELTA", "TILE_DELTA_BATCH":
			for entry: Variant in body.get("updates", body.get("tiles", [])):
				if entry is Dictionary and _from_tile(entry):
					return


## isFreshWaystationActivation + buildWaystationActivationInfo, live path.
func _from_tile(entry: Dictionary) -> bool:
	var raw: Variant = entry.get("waystationJson")
	if not (raw is String) or raw == "":
		return false
	var way: Variant = JSON.parse_string(raw)
	if not (way is Dictionary) or not bool(way.get("activated", false)):
		return false
	var at: Variant = way.get("activatedAt")
	if not (at is float or at is int) or cards.session.now_ms() - float(at) > LIVE_MAX_AGE_MS:
		return false
	var x := int(entry.get("x", 0))
	var y := int(entry.get("y", 0))
	var info := build_info(way, x, y)
	if info.is_empty() or seen(x, y):
		return false
	_mark(x, y)
	show(info)
	return true


## notifyWaystationActivationEventLogEntry.
func _from_log(entry: Dictionary) -> void:
	var x := int(entry.get("x", 0))
	var y := int(entry.get("y", 0))
	if cards.session.self_id == "" or seen(x, y):
		return
	if cards.session.now_ms() - float(entry.get("occurredAt", 0)) > CATCHUP_MAX_AGE_MS:
		_mark(x, y)
		return
	var detail := entry.duplicate()
	detail["activated"] = true
	detail["activatedByPlayerId"] = cards.session.self_id
	var info := build_info(detail, x, y)
	if info.is_empty():
		return
	_mark(x, y)
	show(info)


## buildWaystationActivationInfo: {} unless activated by us with an effect.
func build_info(way: Dictionary, x: int, y: int) -> Dictionary:
	var me := cards.session.self_id
	if not bool(way.get("activated", false)) or me == "" or String(way.get("activatedByPlayerId", "")) != me or String(way.get("grantedEffect", "")) == "":
		return {}
	var info := {"x": x, "y": y}
	for key: String in ["grantedEffect", "revealedAtX", "revealedAtY", "grantedResource", "grantedTownName", "grantedTownX", "grantedTownY", "grantedGold", "grantedGoldTier", "grantedManpower"]:
		if way.has(key) and way[key] != null:
			info[key] = way[key]
	info["revealedTown"] = String(way["grantedEffect"]) == "VISION" and way.has("revealedAtX") and way.has("revealedAtY") \
		and (int(way["revealedAtX"]) != x or int(way["revealedAtY"]) != y)
	var tech_id := String(way.get("grantedTechId", ""))
	if tech_id != "":
		for tech: Variant in cards.session.tech_catalog:
			if tech is Dictionary and String(tech.get("id", "")) == tech_id and String(tech.get("name", "")) != "":
				info["grantedTechName"] = String(tech["name"])
				info["grantedTechId"] = tech_id
	# VISION jumps to the revealed town, POPULATION to the town that grew.
	var population := String(way["grantedEffect"]) == "POPULATION"
	var jump_x := int(way.get("grantedTownX", x) if population else way.get("revealedAtX", x))
	var jump_y := int(way.get("grantedTownY", y) if population else way.get("revealedAtY", y))
	var world := cards.session.world
	info["jump"] = func() -> void: cards.jump(world.index_of(jump_x, jump_y))
	info["view_tech"] = func(id: String) -> void: _view_tech(id)
	return info


## showWaystationActivationOverlay: a card with nothing granted never queues.
## showWaystationActivationOverlayWhenClear: now, or (latest wins) once the
## popup gate opens, looking again every 400 ms.
func show(info: Dictionary) -> void:
	if WaystationCard.reward(info).is_empty():
		return
	if cards.popup_blocked():
		var waiting := _held.is_empty()
		_held = info
		if waiting:
			_recheck()
		return
	cards.enqueue("waystation-activation", func() -> FullscreenCard:
		var spot := Vector2i(int(info["x"]), int(info["y"]))
		if _finds.has(spot):
			info["find"] = _finds[spot]
			_finds.erase(spot)
		return _card(info))


## A card that comes back when Open or Go there left its other reward unread:
## after the screen it opened closes (the queue's hold), or after a look.
func _card(info: Dictionary) -> WaystationCard:
	var card := WaystationCard.make(info)
	card.left_unread.connect(func(looking: bool) -> void:
		if looking:
			await cards.get_tree().create_timer(LOOK_S).timeout
		while is_instance_valid(cards) and cards.popup_blocked():
			await cards.get_tree().create_timer(0.4).timeout
		if not is_instance_valid(cards):
			return
		# Its tile is in the key: another waystation's return must not replace it.
		cards.enqueue("waystation-return:%d,%d" % [int(info["x"]), int(info["y"])], func() -> FullscreenCard: return _card(info)))
	return card


## handleCosmeticFoundMessage: a look found in the waystation joins its card,
## now or when it shows; with no card coming, a line says what it was.
func _found(body: Dictionary) -> void:
	var id := String(body.get("cosmeticId", ""))
	if not WaystationCard.finds().has(id):
		return
	var spot := Vector2i(int(body.get("x", 0)), int(body.get("y", 0)))
	var session := cards.session
	var entry: Dictionary = WaystationCard.finds()[id]
	var find := {"cosmeticId": id, "guest": String(FlowStore.entry.get("mode", "")) == "guest", "color": _own_color(),
		"wear": func() -> void: session.send("SET_COSMETIC", {"slot": String(entry["slot"]), "cosmeticId": id})}
	if _join(spot, find):
		return
	_finds[spot] = find
	await cards.get_tree().create_timer(FIND_WAIT_S).timeout
	if not is_instance_valid(cards) or not _finds.has(spot):
		return
	var waiting := not _held.is_empty() or cards._queue.any(func(queued: Dictionary) -> bool: return queued["key"] == "waystation-activation")
	if not waiting:
		_finds.erase(spot)
		if not _join(spot, find):
			cards.hud.toast("%s · yours to keep" % String(entry["label"]))


## Adds the find to its tile's card, if that card is up.
func _join(spot: Vector2i, find: Dictionary) -> bool:
	var up: Variant = cards._active
	if not (is_instance_valid(up) and up is WaystationCard) or Vector2i(int(up.info["x"]), int(up.info["y"])) != spot:
		return false
	(up as WaystationCard).add_find(find)
	return true


func _own_color() -> Color:
	var territory := cards.session.territory
	var me := cards.session.self_id
	return territory.colors[int(territory.ids[me])] if territory != null and territory.ids.has(me) else Color("38b000")


func _recheck() -> void:
	await cards.get_tree().create_timer(0.4).timeout
	if _held.is_empty() or not is_instance_valid(cards):
		return
	if cards.popup_blocked():
		_recheck()
		return
	var info := _held
	_held = {}
	show(info)


func _view_tech(id: String) -> void:
	var screens: Variant = cards.game.screens
	if screens is HudScreens:
		(screens as HudScreens).open("Manifest")
		var manifest: Variant = (screens as HudScreens)._made.get("Manifest")
		if manifest != null:
			manifest.set("_selected", id)
			(screens as HudScreens).refresh()


func seen(x: int, y: int) -> bool:
	_load()
	return _seen.has("%d,%d" % [x, y])


func _mark(x: int, y: int) -> void:
	_load()
	var key := "%d,%d" % [x, y]
	if _seen.has(key):
		return
	_seen.append(key)
	if _seen.size() > MAX_STORED:
		_seen = _seen.slice(_seen.size() - MAX_STORED)
	cards.write("waystation-shown", cards.session.self_id, _seen)


func _load() -> void:
	var me := cards.session.self_id
	if _seen_for == me:
		return
	_seen_for = me
	var stored: Variant = cards.read("waystation-shown", me, [])
	_seen = stored.duplicate() if stored is Array else []
