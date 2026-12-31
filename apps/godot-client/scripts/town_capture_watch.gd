class_name TownCaptureWatch
extends RefCounted
## Spots our town captures and decides what each shows (client-town-capture-
## detect.ts emitTownCaptureIfCaptured, client-town-capture-pending.ts):
## a tile we had seen before, someone else's (or no one's), that a tile
## delta hands to us, carrying a town before or after (a razed settlement
## has none after). The first capture of a surviving town on this device
## shows the full Town Captured card; later ones only mark the town's
## nameplate (MapLabelsPlateState), and the mark opens the same card.
## Reads each delta before the session merges it (session.raw comes first).

const MAX_UNREAD := 12

var cards: FullscreenCards
## Tile index -> capture info, oldest first (the plate marks' cards).
var unread := {}
## Captures that showed the full card: their plate gets no mark.
var _carded := {}


func _init(owner: FullscreenCards) -> void:
	cards = owner


func take(type: String, body: Dictionary) -> void:
	if type != "TILE_DELTA" and type != "TILE_DELTA_BATCH":
		return
	var session := cards.session
	var me := session.self_id
	if me == "":
		return
	for entry: Variant in body.get("updates", body.get("tiles", [])):
		if not (entry is Dictionary) or not entry.has("x") or not entry.has("y"):
			continue
		if not session.world.in_bounds(int(entry["x"]), int(entry["y"])):
			continue
		var index := session.world.index_of(int(entry["x"]), int(entry["y"]))
		if not session.tiles.has(index):
			continue  # first sight is not a capture
		var before: Dictionary = session.tiles[index]
		var owner := String(before.get("ownerId", ""))
		if owner == me:
			continue
		var after_owner := owner
		if bool(entry.get("ownershipClearOnly", false)):
			after_owner = ""
		elif entry.has("ownerId"):
			after_owner = "" if entry["ownerId"] == null else String(entry["ownerId"])
		if after_owner != me:
			continue
		var town_before: Variant = before.get("town")
		var town_after: Variant = town_before
		if entry.has("townJson"):
			town_after = JSON.parse_string(entry["townJson"]) if entry["townJson"] is String and entry["townJson"] != "" else null
		var town: Variant = town_after if town_after is Dictionary else town_before
		if not (town is Dictionary):
			continue
		var destroyed := not (town_after is Dictionary)
		# Decided now, before the plates see the merged tile (the first card's town gets no mark)...
		var first := not bool(cards.read("town-capture", "first-card-shown", false))
		if first:
			if not destroyed:
				cards.write("town-capture", "first-card-shown", true)
			_carded[index] = true
		else:
			_carded.erase(index)
		# ...and read once the session has merged this delta (the web detects after the merge).
		(func() -> void: announce(info_for(index, session.tile(index), town, destroyed), first)).call_deferred()


## TownCaptureInfo for the town at `index`.
func info_for(index: int, tile: Dictionary, town: Dictionary, destroyed: bool) -> Dictionary:
	var session := cards.session
	var terrain := HudScreenTownText.terrain(session, index, town)
	var target: Variant = town.get("nextPopulationTierUpgrade", {}).get("requiredPopulation") if town.get("nextPopulationTierUpgrade") is Dictionary else null
	if target == null:
		var milestone := HudScreenTownText.milestone(town)
		target = milestone[1] if not milestone.is_empty() else town.get("maxPopulation", 0)
	var settled := 0
	for at: int in session.own_towns:
		if at != index and String(session.tile(at).get("ownershipState", "")) == "SETTLED":
			settled += 1
	return {
		"index": index, "x": index % session.world.width, "y": index / session.world.width,
		"name": String(town.get("name", "")), "tier": String(town.get("populationTier", "SETTLEMENT")),
		"profile": terrain[0], "coastal": terrain[1],
		"population": float(town.get("population", 0)), "max": float(target),
		"owned_towns": settled, "destroyed": destroyed,
		"survey": [] if destroyed else cards.survey.current_reports(),
		"garrison_at_capture": {} if destroyed else garrison_status(index),
	}


## announceTownCapture: the first capture's card, or a mark to open later.
func announce(info: Dictionary, first: bool) -> void:
	var index: int = info["index"]
	if first:
		show(info)
		return
	if bool(info["destroyed"]):
		return
	unread.erase(index)
	unread[index] = info
	while unread.size() > MAX_UNREAD:
		unread.erase(unread.keys()[0])


func wants_mark(index: int) -> bool:
	return not _carded.has(index)


## openUnreadTownCapture; a mark the plate set without a stored capture
## opens the card from the town as it is now.
func open(index: int) -> bool:
	var info: Variant = unread.get(index)
	unread.erase(index)
	if not (info is Dictionary):
		var tile := cards.session.tile(index)
		if not (tile.get("town") is Dictionary) or String(tile.get("ownerId", "")) != cards.session.self_id:
			return false
		info = info_for(index, tile, tile["town"], false)
	show(info)
	return true


## Queued behind any other card; dropped when it went stale meanwhile.
func show(info: Dictionary) -> void:
	cards.survey.begin_capture()
	cards.enqueue("town-capture", func() -> Variant:
		if stale(info.get("garrison_at_capture", {}), garrison_status(info["index"])):
			cards.survey.end_capture([])
			return null
		return TownCaptureCard.make(self, info))


## townCaptureCardStale: garrisoned since (or sent by the player, with
## auto-garrison off) while the card waited.
static func stale(at_capture: Dictionary, now: Dictionary) -> bool:
	if at_capture.get("status") != "ungarrisoned":
		return false
	if now.get("status") == "garrisoned":
		return true
	return now.get("status") == "on_its_way" and not bool(at_capture.get("auto", false))


## townCaptureGarrisonStatus: {} when the tile is not our town any more.
func garrison_status(index: int) -> Dictionary:
	var session := cards.session
	var tile := session.tile(index)
	if not (tile.get("town") is Dictionary) or String(tile.get("ownerId", "")) != session.self_id or session.self_id == "":
		return {}
	var state := String(tile.get("ownershipState", ""))
	if state == "SETTLED":
		return {"status": "garrisoned"}
	var key := "%d,%d" % [index % session.world.width, index / session.world.width]
	if state == "FRONTIER" and not bool(tile.get("fogged", false)) and not HudScreenTownsData.garrisoning(session.player).has(key):
		var prefs: Variant = session.player.get("autoSettle")
		return {"status": "ungarrisoned", "auto": prefs is Dictionary and prefs.get("towns") == true}
	return {"status": "on_its_way"} if state == "FRONTIER" else {}


## coreTownDiscount: Founding Concession takes 2 FOOD slots off each of the first three garrisoned towns.
static func core_discount(session: LiveSession) -> int:
	if not "afc-exchequer-1" in HudScreenBase.as_array(session.player.get("domainIds")):
		return 0
	var held := session.own_towns.keys().filter(func(at: int) -> bool:
		var tile := session.tile(at)
		return String(tile.get("ownershipState", "")) == "SETTLED" and String((tile.get("town", {}) as Dictionary).get("populationTier", "SETTLEMENT")) != "SETTLEMENT")
	return 2 if held.size() < 3 else 0


## capturedTownFoodText: the food the town takes once garrisoned, and what is missing.
func food_text(index: int) -> String:
	var town: Variant = cards.session.tile(index).get("town")
	if not (town is Dictionary) or not (cards.session.player.get("resourceSlots") is Dictionary):
		return ""
	var demand := TileFactsKinds.TOWN_FOOD_SLOT_DEMAND + int(TileFactsKinds.TIER_FOOD_STEP.get(String(town.get("populationTier", "")), 0))
	demand -= core_discount(cards.session)
	if demand <= 0:
		return ""
	var short := demand - int(TileActionCosts.free_slots(cards.session, "FOOD"))
	return "Takes %d food slots, %d short: it idles until you garrison more food." % [demand, short] if short > 0 else "Takes %d food slots. You have them free." % demand


## garrisonCapturedTown: select the town and Garrison it, if it still needs one.
func garrison(index: int) -> bool:
	if garrison_status(index).get("status") != "ungarrisoned":
		return false
	cards.jump(index)
	cards.game.actions.run(index, "settle")
	return true
