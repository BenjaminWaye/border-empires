class_name UnlockWatch
extends RefCounted
## When the unlock celebration shows (client-unlock-celebration-detect.ts,
## -triggers.ts): an achievement a PLAYER_UPDATE newly earns ("Achievement
## earned"), and a kept House Charge a HOUSE_CHARGES push of the same deal
## newly holds ("Charge complete"). The first of each this session is the
## baseline and never celebrates; each unlock celebrates once per device
## (at most 200 remembered). Several queue and show one after another.

const SEEN_LIMIT := 200

var cards: FullscreenCards
var _achievements: Variant = null
var _charges: Variant = null
## UnlockCelebration dictionaries waiting for the slot, oldest first.
var pending: Array = []
var _look_again := true


func _init(owner: FullscreenCards) -> void:
	cards = owner


## The session's baseline (badges earned before this watch attached).
func seed() -> void:
	var view: Variant = cards.session.player.get("achievements")
	if view is Dictionary:
		_achievements = view


func take(type: String, body: Dictionary) -> void:
	if type == "PLAYER_UPDATE" and body.get("achievements") is Dictionary:
		var next: Dictionary = body["achievements"]
		if _achievements is Dictionary:
			_new_achievements(_achievements, next)
		_achievements = next
	elif type == "HOUSE_CHARGES" and body.get("charges") is Array:
		if _charges is Dictionary:
			_new_charges(_charges, body)
		_charges = body
		_look_again = true


## celebrateFoundRegions (client-house-charges-found.ts): the first tile seen of the desert or tundra a kept charge
## names. Land already in view when the charge was dealt is not a find. Called each frame; looks only after news.
func look() -> void:
	if not _look_again or not (_charges is Dictionary):
		return
	_look_again = false
	for entry: Variant in _charges.get("charges", []):
		if not (entry is Dictionary) or not (String(entry.get("kind", "")) in ["DESERT", "TUNDRA"]) or not (entry.get("areaTileKeys") is Array):
			continue
		var key := "found:%d:%s" % [int(_charges.get("dealtAt", 0)), String(entry.get("id", ""))]
		if _seen(key) or not (entry["areaTileKeys"] as Array).any(func(tile: Variant) -> bool: return ChargeGuide.explored_key(cards.session, String(tile))):
			continue
		_mark(key)
		if entry.get("kept") == true:
			queue(found(entry))


func tiles_changed(_indices: PackedInt32Array) -> void:
	_look_again = true


## foundCelebration.
static func found(charge: Dictionary) -> Dictionary:
	var size := int(charge.get("areaTiles", (charge.get("areaTileKeys", []) as Array).size()))
	return {"kind": "charge", "eyebrow": "Found", "title": region_name(charge), "emblem": String(charge.get("kind", "")),
		"line": "%d tiles · your charge asks for %d garrisoned" % [size, ceili(size * ChargeText.GARRISON_SHARE)]}


static func region_name(charge: Dictionary) -> String:
	var targets: Variant = charge.get("targets")
	return String(targets[0].get("name", "")) if targets is Array and not targets.is_empty() else String(charge.get("title", ""))


## chargeRegionNameAt: what open ground in a kept charge's desert or tundra is called, or "".
static func place_name(charges: Array, world: WorldData, state: Dictionary, index: int) -> String:
	for own: String in ["town", "townName", "dockId", "resource", "waystation", "afc", "naturalWonder"]:
		if state.has(own):
			return ""
	var key := "%d,%d" % [index % world.width, index / world.width]
	for charge: Dictionary in charges:
		if charge.get("kept") == true and String(charge.get("kind", "")) in ["DESERT", "TUNDRA"] and charge.get("areaTileKeys") is Array and key in charge["areaTileKeys"]:
			return region_name(charge)
	return ""


func _new_achievements(prev: Dictionary, next: Dictionary) -> void:
	var was: Dictionary = prev.get("earned", {}) if prev.get("earned") is Dictionary else {}
	var now: Dictionary = next.get("earned", {}) if next.get("earned") is Dictionary else {}
	var catalog: Variant = SocialState.data().get("achievements")
	for achievement: Variant in catalog if catalog is Array else []:
		var id := String(achievement.get("id", ""))
		if not now.has(id) or now[id] == null or (was.has(id) and was[id] != null):
			continue
		var key := "ach:%s:%d" % [id, int(now[id])]
		if _seen(key):
			continue
		_mark(key)
		queue({"kind": "achievement", "eyebrow": "Achievement earned", "title": String(achievement.get("name", "")), "line": String(achievement.get("goal", ""))})


func _new_charges(prev: Dictionary, next: Dictionary) -> void:
	if prev.get("dealtAt") != next.get("dealtAt"):
		return
	var was := {}
	for charge: Variant in prev.get("charges", []):
		if charge is Dictionary and charge.get("held") == true:
			was[charge.get("id")] = true
	for charge: Variant in next.get("charges", []):
		if not (charge is Dictionary) or charge.get("kept") != true or charge.get("held") != true or was.has(charge.get("id")):
			continue
		var key := "charge:%d:%s" % [int(next.get("dealtAt", 0)), String(charge.get("id", ""))]
		if _seen(key):
			continue
		_mark(key)
		queue({"kind": "charge", "eyebrow": "Charge complete", "title": String(charge.get("title", "")),
			"line": "Hold it to the crowning: +%d Domain" % domain(charge), "emblem": String(charge.get("kind", ""))})


## houseChargeDomain: one per difficulty pip, else by stored rarity.
static func domain(charge: Dictionary) -> int:
	if charge.get("difficultyScored") == true:
		return clampi(int(round(float(charge.get("renown", 1)))), 1, 4) if int(round(float(charge.get("renown", 1)))) != 0 else 1
	return int({"COMMON": 1, "RARE": 2, "MYTHIC": 4}.get(String(charge.get("rarity", "")), 0))


## queueUnlockCelebration.
func queue(celebration: Dictionary) -> void:
	pending.append(celebration)
	_request()


func _request() -> void:
	if pending.is_empty():
		return
	cards.enqueue("unlock-celebration", func() -> Variant:
		if pending.is_empty():
			return null
		var card := UnlockCelebrationCard.make(pending.pop_front())
		card.closed.connect(_request)
		return card)


func _seen(key: String) -> bool:
	var keys: Variant = cards.read("unlock", "seen", [])
	return keys is Array and (keys as Array).has(key)


func _mark(key: String) -> void:
	var stored: Variant = cards.read("unlock", "seen", [])
	var keys: Array = (stored as Array).duplicate() if stored is Array else []
	keys.erase(key)
	keys.append(key)
	cards.write("unlock", "seen", keys.slice(maxi(0, keys.size() - SEEN_LIMIT)))
