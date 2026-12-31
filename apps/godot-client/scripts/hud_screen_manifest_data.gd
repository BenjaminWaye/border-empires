class_name HudScreenManifestData
extends RefCounted
## What the web Manifest screen works out from the catalog
## (client-hud-v2-manifest.ts): each node's state, what it unlocks, prices and
## the wording of the detail lines. The tables the web client reads from its
## own modules are in data/manifest.json (tools/export-manifest.mjs).

## The one ability used from your own tile, not on its target.
const SWEEP_WHERE := "Survey Sweep: on your Aether Tower's tile, under Aether"
const LANES := [["economy", "Economy"], ["manpower", "Manpower"], ["war", "War"], ["aether", "Aether"]]
const ROMAN := ["I", "II", "III", "IV", "V", "VI", "VII"]
const CATEGORY_TAG := {"AFC_MODULE": "MOD", "CREW_OFFICE_CONSIGNMENT": "CREW", "CHARTER_WARRANT": "CHTR", "DOSSIER": "DOSS"}
const CATEGORY_NAME := {"AFC_MODULE": "AFC Module", "CREW_OFFICE_CONSIGNMENT": "Crew / Office", "CHARTER_WARRANT": "Charter", "DOSSIER": "Dossier"}
const FORT_TYPES := ["FORT", "PALISADE", "TITANIUM_BASTION", "THUNDER_BASTION"]
## How long a commission waits for the server before a tap may send it again.
const PENDING_TIMEOUT_MS := 30000.0

static var _tables := {}
static var _art := {}


static func tables() -> Dictionary:
	if _tables.is_empty():
		var parsed: Variant = JSON.parse_string(FileAccess.get_file_as_string("res://data/manifest.json"))
		_tables = parsed if parsed is Dictionary else {"effects": {}, "abilities": {}, "structures": {}, "abilityInfo": {}, "resources": {}, "synergies": {}, "effectLabels": {}}
	return _tables


static func roman(tier: int) -> String:
	return ROMAN[tier - 1] if tier >= 1 and tier <= ROMAN.size() else str(tier)


static func short_name(name: String) -> String:
	for tail: String in [" Module", " Consignment", " Dossier"]:
		if name.ends_with(tail):
			return name.substr(0, name.length() - tail.length())
	return name


static func lane_of(tech: Dictionary) -> String:
	var branch := String(tech.get("branch", ""))
	for lane: Array in LANES:
		if lane[0] == branch:
			return branch
	return "other"


static func lane_name(tech: Dictionary) -> String:
	var branch := String(tech.get("branch", ""))
	for lane: Array in LANES:
		if lane[0] == branch:
			return lane[1]
	return "Other"


static func prereqs(tech: Dictionary) -> Array:
	var ids: Variant = tech.get("prereqIds")
	return ids if ids is Array else []


static func needs(tech: Dictionary) -> Dictionary:
	var requirements: Variant = tech.get("requirements")
	return requirements if requirements is Dictionary else {}


## "owned", "available" or "locked" (manifestNodeState): available means it
## may be commissioned now, whether or not the coin is there.
static func state_of(tech: Dictionary, owned: Array, choices: Array) -> String:
	var id := String(tech.get("id", ""))
	if id in owned:
		return "owned"
	if String(tech.get("lockedReason", "")) != "":
		return "locked"
	var is_choice := id in choices
	if choices.is_empty():
		is_choice = prereqs(tech).all(func(parent: Variant) -> bool: return parent in owned)
	return "available" if is_choice or needs(tech).get("canResearch") == true else "locked"


static func affordable(tech: Dictionary, gold: float) -> bool:
	var can: Variant = needs(tech).get("canResearch")
	return can if can is bool else gold >= float(needs(tech).get("gold", 0))


## researchedCountAfter (tech-ambaric-transformer.ts): these bring the Ambaric Transformer along, which counts too.
const BRINGS_TRANSFORMER := ["urban-mintworks", "grand-levy-doctrine", "world-engine", "aegis-dome", "astral-dock", "aeronautics", "radar"]


static func count_after(owned: Variant, tech_id: String) -> int:
	return owned.size() + 1 + (1 if BRINGS_TRANSFORMER.has(tech_id) and not owned.has("plastics") else 0)


## The shared price after `researched` Manifests (techGoldCostForResearchedCount).
static func gold_cost(researched: int, discount := 0.0) -> int:
	var cost := 10
	for nth in range(1, researched + 1):
		cost += 30 if nth < 5 else (40 if nth < 10 else 50)
	return maxi(0, int(ceil(cost * (1.0 - discount) - 0.000001)))


## pricedManifestCountForPrice (tech-economy.ts): how many Manifests the server's price counts. One a waystation gave is held but not counted.
static func priced_count(requirements: Dictionary) -> int:
	var base := int(requirements.get("goldBeforeDiscount", requirements.get("gold", 0)))
	var count := 0
	while gold_cost(count) < base:
		count += 1
	return count


## "70 − 10% Calculating Engine", or "" at full price.
static func discount_note(tech: Dictionary) -> String:
	var base: Variant = needs(tech).get("goldBeforeDiscount")
	var fraction: Variant = needs(tech).get("goldDiscountFraction")
	if not (base is float or base is int) or not (fraction is float or fraction is int) or float(fraction) <= 0.0:
		return ""
	return "%s − %d%% Calculating Engine" % [HudScreenBase.num(float(base)), int(round(float(fraction) * 100.0))]


## "Next 40 Coin · 1 / 42" (manifestHeadRightHtml).
## rich = true styles the amount like the web's head figures: bold bright gold.
static func head_note(techs: Array, owned: Array, rich := false) -> String:
	var count := 0
	var next: Dictionary = {}
	for tech: Variant in techs:
		if not (tech is Dictionary):
			continue
		if String(tech.get("id", "")) in owned:
			count += 1
		elif next.is_empty():
			next = tech
	var lead := ""
	if not next.is_empty() and needs(next).has("gold"):
		var note := discount_note(next)
		var amount := "%s Coin" % HudScreenBase.num(float(needs(next)["gold"]))
		if rich:
			amount = "[b][color=#f0cf82]%s[/color][/b]" % amount
			note = note.replace("[", "[lb]")
		lead = "Next %s%s · " % [amount, " (%s)" % note if note != "" else ""]
	return "%s%d / %d" % [lead, count, techs.size()]


## "Need 30 more Coin · +24.0/day · about Sun 06:00" (coinShortText), or "" when
## affordable. A clock time, not a countdown: coin arrives in batches, so a
## countdown sat still for hours.
static func coin_short(gold: float, cost: float, net_per_minute: float, now_ms: float) -> String:
	var short := cost - floorf(gold)
	if short <= 0.0:
		return ""
	var per_day := net_per_minute * 1440.0
	var text := "Need %s more Coin · %s%.1f/day" % [HudScreenBase.num(short), "+" if per_day >= 0.0 else "−", absf(per_day)]
	if not (net_per_minute > 0.0):
		return text + " · feed a town for Coin"
	var ready := HudCoinClock.ready(gold, cost, net_per_minute, now_ms)
	return "%s · %s" % [text, ready] if ready != "" else text


## What a Manifest unlocks, in the web's order: buildings, abilities, then the
## resource it reveals. Each: kind, key, label, art, crop.
static func unlocks(tech: Dictionary) -> Array:
	var out: Array = []
	var effects: Variant = tech.get("effects")
	if not (effects is Dictionary):
		return out
	var data := tables()
	var seen := {}
	for key: String in effects:
		for type: String in data["effects"].get(key, []):
			var row: Dictionary = data["structures"].get(type, {})
			if seen.has(type) or row.get("monumentPart") == true:
				continue
			seen[type] = true
			out.append({"kind": "structure", "key": type, "label": String(row.get("name", type)), "art": row.get("art"), "crop": row.get("crop"), "gain": row.get("gain"), "where": row.get("where"), "slots": row.get("slots", [])})
	for key: String in effects:
		if not (effects[key] is bool and effects[key]):
			continue
		for ability: String in data["abilities"].get(key, []):
			if seen.has(ability):
				continue
			seen[ability] = true
			var row: Dictionary = data["abilityInfo"].get(ability, {})
			out.append({"kind": "ability", "key": ability, "label": String(row.get("name", ability)), "art": row.get("art"), "crop": null, "gain": row.get("gain"), "where": SWEEP_WHERE if ability == "survey_sweep" else null})
	var revealed: Variant = effects.get("revealResource")
	if revealed is String and data["resources"].has(revealed.to_upper()):
		var resource: String = revealed.to_upper()
		var word := resource.substr(0, 1) + resource.substr(1).to_lower()
		out.append({"kind": "resource", "key": resource, "label": "Reveal " + word, "art": data["resources"][resource].get("art"), "crop": null, "where": "Reveal %s: marks deposits on tiles in sight, in the Resources lens" % word})
	return out


## The working Aether Tower of ours to sweep from (client-hud-v2-sweep-pointer.ts), nearest `from`; -1 without the
## Manifest or a tower.
static func sweep_tower(session: LiveSession, from: Vector2) -> int:
	if not TileActionAbilities.known(session, "survey"):
		return -1
	var best := -1
	var away := INF
	for index: int in session.tiles:
		var tower: Variant = session.tiles[index].get("observatory")
		if not (tower is Dictionary) or String(tower.get("ownerId", "")) != session.self_id or String(tower.get("status", "")) != "active":
			continue
		var far := from.distance_to(Vector2(index % session.world.width, index / session.world.width))
		if far < away:
			away = far
			best = index
	return best


## "Fort: Need a free TITANIUM slot" for each building the Manifest unlocks
## whose resource slots the player cannot spare (clientManifestSlotNeeds).
static func slot_needs(session: LiveSession, list: Array) -> Dictionary:
	var out := {}
	var slots: Variant = session.player.get("resourceSlots")
	var supply: Dictionary = HudScreenBase.as_dict(slots.get("supply")) if slots is Dictionary else {}
	var demand: Dictionary = HudScreenBase.as_dict(slots.get("demand")) if slots is Dictionary else {}
	for unlock: Dictionary in list:
		if unlock["kind"] != "structure":
			continue
		var type: String = unlock["key"]
		var required: Array = unlock.get("slots", [])
		if required.is_empty():
			continue
		if type == "OBSERVATORY":
			required = [{"resource": "CRYSTAL", "count": _towers(session) + 1}]
		for need: Dictionary in required:
			var resource := String(need["resource"])
			var count := int(need["count"])
			if resource == "CRYSTAL" and type == "OBSERVATORY" and _towers(session) < _effect(session, "observatoryCrystalSlotWaiverCount"):
				continue
			if resource == "TITANIUM" and type in FORT_TYPES and _forts(session) < _effect(session, "fortTitaniumSlotWaiverCount"):
				continue
			var free := int(float(supply.get(resource, 0)) - float(demand.get(resource, 0)))
			if free >= count:
				continue
			var deficit := " · %d short" % -free if free < 0 else ""
			var reason := "Need a free %s slot%s" % [resource, deficit]
			if count > 1:
				reason = "Need %d free %s slots%s" % [count, resource, deficit] if deficit != "" else "Need %d free %s slots (have %d)" % [count, resource, maxi(0, free)]
			out[type] = "%s: %s" % [unlock["label"], reason]
			break
	return out


static func _effect(session: LiveSession, key: String) -> float:
	var best := 0.0
	var held := HudScreenBase.as_array(session.player.get("domainIds"))
	for domain: Variant in session.domain_catalog:
		if domain is Dictionary and domain.get("id") in held:
			var value: Variant = HudScreenBase.as_dict(domain.get("effects")).get(key)
			if value is float or value is int:
				best = maxf(best, float(value))
	return best


static func _mine(session: LiveSession, field: String, active_only: bool) -> int:
	var me := String(session.player.get("id", ""))
	var count := 0
	for index: int in session.tiles:
		var tile: Dictionary = session.tiles[index]
		var built: Variant = tile.get(field)
		if not (built is Dictionary) or String(built.get("ownerId", "")) != me:
			continue
		if active_only and (String(built.get("status", "")) == "inactive" or HudScreenBase.as_dict(tile.get("naturalWonder")).get("type") == "WATCHTOWER_ENGINE"):
			continue
		if not active_only and String(tile.get("ownerId", "")) != me:
			continue
		count += 1
	return count


static func _towers(session: LiveSession) -> int:
	return _mine(session, "observatory", true)


static func _forts(session: LiveSession) -> int:
	return _mine(session, "fort", false)


## The web's cropped art (croppedArtHtml): the crop box scaled to fill a
## `pixels` square. Null when the file is missing.
static func art(file: Variant, crop: Variant, pixels: int) -> Texture2D:
	if not (file is String) or file == "":
		return null
	var key := "%s@%d" % [file, pixels]
	if _art.has(key):
		return _art[key]
	var texture: Texture2D = null
	var path: String = "res://icons/" + file
	var box := Rect2(0, 0, 1, 1)
	if crop is Array and crop.size() == 4:
		box = Rect2(float(crop[0]), float(crop[1]), float(crop[2]), float(crop[3]))
	if file.ends_with(".svg") and FileAccess.file_exists(path):
		var source := FileAccess.get_file_as_string(path)
		var image := Image.new()
		# Twice the slot, so it stays sharp on dense screens.
		var native := _svg_width(source)
		if image.load_svg_from_string(source, pixels * 2.0 / (maxf(box.size.x, box.size.y) * native)) == OK:
			var whole := Vector2(image.get_size())
			var region := Rect2i((box.position * whole).floor(), (box.size * whole).ceil()).intersection(Rect2i(Vector2i.ZERO, image.get_size()))
			if region.size.x > 0 and region.size.y > 0:
				texture = ImageTexture.create_from_image(image.get_region(region))
	elif ResourceLoader.exists(path):
		texture = load(path)
	_art[key] = texture
	return texture


static func _svg_width(source: String) -> float:
	var found := RegEx.create_from_string("<svg[^>]*\\swidth=\"([\\d.]+)").search(source)
	if found == null:
		found = RegEx.create_from_string("viewBox=\"[-\\d.]+[ ,]+[-\\d.]+[ ,]+([\\d.]+)").search(source)
	return maxf(float(found.get_string(1)), 1.0) if found != null else 128.0
