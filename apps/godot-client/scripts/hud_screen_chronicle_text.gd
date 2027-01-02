class_name HudScreenChronicleText
extends RefCounted
## What a personal-activity card says, its tone and its clock, as the web
## client words them (client-activity-dashboard-format.ts, -combat-text.ts,
## -diplomacy-text.ts, -supply-text.ts, -features.ts, -tone.ts, -time.ts).

const GLYPHS := {"gain": "▲", "loss": "▼", "hold": "◆", "neutral": "•"}
const DEFENSES := {"PALISADE": "Palisade", "FORT": "Fort", "TITANIUM_BASTION": "Titanium Bastion", "THUNDER_BASTION": "Thunder Bastion"}
const WEEKDAYS := ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]
const MONTHS := ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
const SUPPLY := ["FOOD", "CRYSTAL", "TITANIUM", "UMBRITE", "LUXURY_BIOTA", "PRECURSOR_SALVAGE"]
const TIER_NAMES := {"SETTLEMENT": "Settlement", "TOWN": "Town", "CITY": "City", "GREAT_CITY": "Great City", "METROPOLIS": "Monumental City"}

var screen: HudScreenBase
var me := ""


func _init(owner: HudScreenBase) -> void:
	screen = owner
	me = owner.session.self_id


func who(id: Variant) -> String:
	var key := String(id) if id != null else ""
	if key == "":
		return ""
	if key.begins_with("barbarian"):
		return "Insurgents"  # PLANETARY_DEFENSE_DISPLAY_NAME
	var named := screen.player_name(key)
	return named if named != "" else key


static func _n(value: Variant) -> int:
	return int(round(float(value))) if value != null else 0


static func plural(count: int, noun: String) -> String:
	return "%d %s%s" % [count, noun, "" if count == 1 else "s"]


static func list_names(names: Array) -> String:
	if names.size() <= 1:
		return String(names[0]) if names.size() == 1 else ""
	return "%s and %s" % [", ".join(PackedStringArray(names.slice(0, -1))), names[-1]]


static func _join(parts: Array) -> String:
	return " · ".join(PackedStringArray(parts.filter(func(part: Variant) -> bool: return part != null and String(part) != "")))


# ---- time (the device's local clock, as the browser's) ----

static func _local(at: float) -> Dictionary:
	var bias := int(Time.get_time_zone_from_system().get("bias", 0)) * 60
	return Time.get_datetime_dict_from_unix_time(int(at / 1000.0) + bias)


static func clock(at: float) -> String:
	var d := _local(at)
	return "%02d:%02d" % [d["hour"], d["minute"]]


static func _day_offset(at: float, now: float) -> int:
	var a := _local(at)
	var n := _local(now)
	var day_a := Time.get_unix_time_from_datetime_dict({"year": a["year"], "month": a["month"], "day": a["day"]})
	var day_n := Time.get_unix_time_from_datetime_dict({"year": n["year"], "month": n["month"], "day": n["day"]})
	return int(round(float(day_a - day_n) / 86400.0))


## "TODAY", "YESTERDAY" or "DEC 14".
static func day_heading(at: float, now: float) -> String:
	var offset := _day_offset(at, now)
	if offset == 0:
		return "TODAY"
	if offset == -1:
		return "YESTERDAY"
	var d := _local(at)
	return ("%s %d" % [MONTHS[int(d["month"]) - 1], d["day"]]).to_upper()


## "", "Mon" or "14 Dec": the day tag a lifted group's rows stack over the clock.
static func short_day_tag(at: float, now: float) -> String:
	var offset := _day_offset(at, now)
	if offset == 0:
		return ""
	var d := _local(at)
	return String(WEEKDAYS[int(d["weekday"])]) if absi(offset) < 7 else "%d %s" % [d["day"], MONTHS[int(d["month"]) - 1]]


static func relative_day_time(at: float, now: float) -> String:
	var offset := _day_offset(at, now)
	if offset == 0:
		return clock(at)
	if offset == -1:
		return "yesterday " + clock(at)
	if offset == 1:
		return "tomorrow " + clock(at)
	return "%s %s" % [short_day_tag(at, now), clock(at)]


# ---- tone ----

func tone(card: Dictionary) -> String:
	match String(card.get("kind", "")):
		"TERRITORY_FLIP_GROUP":
			return "gain" if String(card.get("direction", "")) == "GAINED" else "loss"
		"COMBAT":
			var won := bool(card.get("attackerWon", false))
			if String(card.get("attackerId", "")) == me:
				return "gain" if won else "loss"
			return "loss" if won else "hold"
		"COMBAT_GROUP":
			var took := _n(card.get("captures")) > 0
			if String(card.get("role", "")) == "ATTACKER":
				return "gain" if took else "loss"
			return "loss" if took else "hold"
		"SIEGE":
			return "loss" if String(card.get("outcome", "")) == "FELL" else "hold"
		"TOWN_CAPTURED", "DOCK_CAPTURED", "MUSTER_CAPTURED", "TOWN_UPGRADED":
			return "gain"
		"TOWN_LOST", "DOCK_LOST", "MUSTER_LOST":
			return "loss"
		"SUPPLY_ENDED":
			var got: Dictionary = HudScreenBase.as_dict(card.get("youGot"))
			return "loss" if String(card.get("byPlayerId", "")) != me and got.values().any(func(amount: Variant) -> bool: return amount != null and float(amount) > 0.0) else "neutral"
		"DIPLOMACY":
			var event := String(card.get("event", ""))
			if event == "TRUCE_BROKEN":
				return "neutral" if String(card.get("byPlayerId", "")) == me else "loss"
			return "hold" if event in ["TRUCE_STARTED", "TRUCE_EXTENDED", "ALLIANCE_FORMED"] else "neutral"
	return "neutral"


## [x, y] or [] for a card with no place.
static func coordinates(card: Dictionary) -> Array:
	if String(card.get("kind", "")) in ["TRUNCATION_NOTE", "DIPLOMACY", "SUPPLY_ENDED"] or not card.has("x"):
		return []
	return [int(card["x"]), int(card["y"])]


# ---- features ----

func _structure(type: Variant) -> String:
	var named := String(screen.game.actions.structure_name(String(type))) if screen.game != null and screen.game.actions != null else HudScreenBase.words(String(type))
	return named.trim_prefix("The ").trim_prefix("the ")


func _feature_list(features: Variant, already := "") -> String:
	var names: Array = []
	var skipped := false
	for feature: Variant in HudScreenBase.as_array(features):
		if not (feature is Dictionary):
			continue
		var count := _n(feature.get("count"))
		var kind := String(feature.get("kind", ""))
		if not skipped and already != "" and kind == "STRUCTURE" and String(feature.get("structureType", "")) == already:
			skipped = true
			count -= 1
		if count <= 0:
			continue
		var named := "landmark"
		match kind:
			"STRUCTURE": named = _structure(feature.get("structureType"))
			"DOCK": named = "Dock"
			"AFC": named = "Automated Fabrication Complex"
			"NATURAL_WONDER": named = "%s %s" % [_structure(feature.get("wonderType")), "relic" if _n(feature.get("relicVersion")) == 1 else "wonder"]
		names.append(named if count == 1 else "%s ×%d" % [named, count])
	return list_names(names)


func _features_note(features: Variant, owner: String, lead: String, already := "") -> String:
	var list := _feature_list(features, already)
	return " (%s %s%s)" % [lead, owner + " " if owner != "" else "", list] if list != "" else ""


# ---- text ----

func text(card: Dictionary, now: float) -> String:
	var other := who(card.get("counterpartyPlayerId"))
	match String(card.get("kind", "")):
		"COMBAT": return _combat(card)
		"COMBAT_GROUP": return _combat_group(card, other)
		"SIEGE": return _siege(card)
		"TERRITORY_FLIP_GROUP": return _territory(card, other)
		"WAYSTATION_ACTIVATED": return _waystation(card)
		"TOWN_CAPTURED", "TOWN_LOST": return _town(card, other)
		"TOWN_UPGRADED": return "%s upgraded to %s · %d coin" % [String(card.get("townName", "Your town")), HudScreenTownText.tier_label(String(card.get("townTier", ""))), _n(card.get("goldCost"))]
		"DOCK_CAPTURED": return "Captured a Dock%s" % (" from " + other if other != "" else "")
		"DOCK_LOST": return "Lost your Dock%s" % (" to " + other if other != "" else "")
		"MUSTER_LOST":
			var cut := bool(card.get("cutOff", false))
			var fell := _n(card.get("regiments"))
			var lost := "%d regiment%s destroyed" % [fell, "" if fell == 1 else "s"] if fell > 0 else "−%d manpower" % _n(card.get("amount"))
			var by := (" by " if cut else " to ") + other if other != "" else ""
			return "Lost muster flag%s%s · %s" % [" · cut off" if cut else "", by, lost]
		"MUSTER_CAPTURED":
			var gained := _n(card.get("gained", card.get("amount")))
			var capped := " (%d on flag, at cap)" % _n(card.get("amount")) if gained < _n(card.get("amount")) else ""
			return "Captured muster flag%s · +%d manpower%s" % [" from " + other if other != "" else "", gained, capped]
		"BUILDING_COMPLETED":
			var parts := ["%s completed" % String(screen.game.actions.structure_name(String(card.get("structureType", ""))))]
			if _n(card.get("instantGold")) > 0:
				parts.append("+%d coin" % _n(card.get("instantGold")))
			if _n(card.get("populationBurst")) > 0:
				parts.append("+%d population" % _n(card.get("populationBurst")))
			return _join(parts)
		"SCOUT_REPORT":
			var found := _scout(card)
			var turned := " · turned back at %s's border" % who(card.get("blockedByPlayerId")) if String(card.get("blockedByPlayerId", "")) != "" else ""
			return "Scout drone %s%s" % ["found " + found if found != "" else "found nothing new", turned]
		"SCOUT_SIGHTED": return "Foreign scouts sighted over your land: %s" % who(card.get("scoutPlayerId"))
		"DIPLOMACY":
			var note := String(card.get("note", ""))
			return _diplomacy(card, now) + (" · “%s”" % note if note != "" else "")
		"SUPPLY_ENDED": return _supply(card, other)
		"TRUNCATION_NOTE": return "%d smaller event%s not shown" % [_n(card.get("hiddenCount")), "" if _n(card.get("hiddenCount")) == 1 else "s"]
	return "Activity on your territory"


func _territory(card: Dictionary, other: String) -> String:
	var tiles := plural(_n(card.get("tileCount")), "tile")
	var lost := String(card.get("direction", "")) == "LOST"
	var lead := "Lost %s%s" % [tiles, " to " + other if other != "" else ""] if lost else "+%s claimed%s" % [tiles, " (%s)" % other if other != "" else ""]
	var features: Array = HudScreenBase.as_array(card.get("features"))
	var afcs := 0
	if lost:
		for feature: Variant in features:
			if feature is Dictionary and String(feature.get("kind", "")) == "AFC":
				afcs += _n(feature.get("count"))
	if afcs > 0:
		features = features.filter(func(feature: Variant) -> bool: return not (feature is Dictionary) or String(feature.get("kind", "")) != "AFC")
		lead = "Lost your AFC%s (Automated Fabrication Complex, not a town)%s · %s" % [" ×%d" % afcs if afcs > 1 else "", " to " + other if other != "" else "", tiles]
	var list := _feature_list(features)
	var owner := "your " if lost else ("their " if other != "" else "")
	return "%s · incl. %s%s" % [lead, owner, list] if list != "" else lead


func _waystation(card: Dictionary) -> String:
	var resource := String(card.get("grantedResource", "resource")).to_lower()
	match String(card.get("grantedEffect", "")):
		"TECH":
			var id := String(card.get("grantedTechId", ""))
			if id == "":
				return "Waystation activated · no unowned Manifest remained"
			for tech: Variant in screen.session.tech_catalog:
				if tech is Dictionary and String(tech.get("id", "")) == id:
					return "Waystation activated · %s granted" % tech.get("name", id)
			return "Waystation activated · %s granted" % id
		"RESOURCE_TILE": return "Waystation captured · %s site discovered" % resource
		"RESOURCE_SLOT": return "Waystation activated · +1 %s slot" % resource
		"GOLD": return "Waystation activated · +%d Coin" % _n(card.get("grantedGold"))
		"MANPOWER": return "Waystation activated · +%d manpower" % _n(card.get("grantedManpower"))
		"POPULATION": return "Waystation activated · +%d population" % _n(card.get("populationBurst")) if _n(card.get("populationBurst")) > 0 else "Waystation activated · no eligible town received population"
	return "Waystation activated · a nearby area revealed for a few minutes"


func _town(card: Dictionary, other: String) -> String:
	var town := String(card.get("townName", "a %s" % String(TIER_NAMES.get(String(card.get("townTier", "")), "town"))))
	var lost := String(card.get("kind", "")) == "TOWN_LOST"
	var survived := bool(card.get("townSurvived", false))
	if lost and bool(card.get("lostToStrike", false)) and other != "":
		return "Lost %s in a strike by %s · %s" % [town, other, "left unclaimed" if survived else "settlement razed"]
	if lost and other == "" and survived:
		return "Lost %s · left unclaimed" % town
	var outcome := "Lost %s%s" % [town, " to " + other if other != "" else ""] if lost else "Captured %s%s" % [town, " from " + other if other != "" else ""]
	return "%s · %s" % [outcome, "%d population remaining" % _n(card.get("populationAfter")) if survived else "settlement razed"]


func _gold(attacked: bool, card: Dictionary) -> String:
	if attacked and _n(card.get("pillagedGold")) > 0:
		return "+%d coin plundered" % _n(card.get("pillagedGold"))
	if not attacked and _n(card.get("defenderGoldLoss")) > 0:
		return "−%d coin raided from you" % _n(card.get("defenderGoldLoss"))
	return ""


func _manpower(attacked: bool, card: Dictionary) -> String:
	return "−%d manpower" % _n(card.get("manpowerLoss")) if attacked and float(card.get("manpowerLoss", 0)) > 0.0 else ""


func _combat(card: Dictionary) -> String:
	var attacked := String(card.get("attackerId", "")) == me
	var other := who(card.get("defenderId") if attacked else card.get("attackerId"))
	var variant := String(card.get("defenseVariant", ""))
	var defense := String(DEFENSES.get(variant, "fortification")) if variant != "" else ""
	var won := bool(card.get("attackerWon", false))
	var seized := bool(card.get("originSeized", false))
	var outcome := ""
	if attacked and won:
		outcome = ("Captured %s from %s" % ["a %s tile" % defense if defense != "" else "a tile", other] if other != "" else "Captured a tile") + _features_note(card.get("capturedFeatures"), "their" if other != "" else "", "with", variant)
	elif attacked:
		outcome = "Your attack %swas repelled%s%s" % ["on %s " % other if other != "" else "", " by their " + defense if defense != "" else "", " and they seized your launch tile" + _features_note(card.get("seizedOriginFeatures"), "your", "with") if seized else ""]
	elif won:
		outcome = "%s %s%s" % ["Your %s fell to" % defense if defense != "" else "Lost a tile to", other, _features_note(card.get("capturedFeatures"), "your", "with", variant)]
	else:
		outcome = "%s %s%s" % ["Your %s repelled" % defense if defense != "" else "Repelled", other, " and seized the tile they attacked from" + _features_note(card.get("seizedOriginFeatures"), "their", "with") if seized else ""]
	return _join([outcome, _gold(attacked, card), _manpower(attacked, card)])


func _combat_group(card: Dictionary, other: String) -> String:
	var attempts := _n(card.get("attempts"))
	var captures := _n(card.get("captures"))
	var failed := attempts - captures
	var attacked := String(card.get("role", "")) == "ATTACKER"
	var origins := _n(card.get("originsSeized"))
	var captured := _features_note(card.get("capturedFeatures"), ("their" if other != "" else "") if attacked else "your", "incl.")
	var seized := _features_note(card.get("seizedOriginFeatures"), "your" if attacked else "their", "incl.")
	var outcome := ""
	if attacked:
		var assault := "Your assault on %s" % (other if other != "" else "unclaimed land")
		if failed == 0:
			outcome = "Took %s from %s%s" % [plural(captures, "tile"), other, captured] if other != "" else "Took %s%s" % [plural(captures, "unclaimed tile"), captured]
		elif captures == 0:
			outcome = "%s: %s, all repelled" % [assault, plural(attempts, "attack")]
		else:
			outcome = "%s: %s, %s taken%s" % [assault, plural(attempts, "attack"), plural(captures, "tile"), captured]
		if origins > 0:
			outcome += " · they seized %s%s" % [plural(origins, "launch tile"), seized]
	else:
		var attacker := other if other != "" else "an unknown attacker"
		if failed == 0:
			outcome = "Lost %s%s to %s" % [plural(captures, "tile"), captured, attacker]
		elif captures == 0:
			outcome = "Repelled %s from %s" % [plural(attempts, "attack"), attacker]
		else:
			outcome = "%s%s attacked %d times: %d repelled, %s lost%s" % [attacker.left(1).to_upper(), attacker.substr(1), attempts, failed, plural(captures, "tile"), captured]
		if origins > 0:
			outcome += " · seized %d of their tiles%s" % [origins, seized]
	return _join([outcome, _gold(attacked, card), _manpower(attacked, card)])


func _siege(card: Dictionary) -> String:
	var variant := String(card.get("defenseVariant", ""))
	var target := "your %s" % DEFENSES.get(variant, "fortification") if variant != "" else "your tile"
	var repelled := _n(card.get("assaultsRepelled"))
	var origins := _n(card.get("originsSeized"))
	var detail := "seized %d of their tiles%s" % [origins, _features_note(card.get("seizedOriginFeatures"), "their", "incl.")] if origins > 0 else ""
	if String(card.get("outcome", "")) != "FELL":
		var attackers := HudScreenBase.as_array(card.get("attackerIds")).map(func(id: Variant) -> String: return who(id))
		return _join(["%s%s held: repelled %s from %s" % [target.left(1).to_upper(), target.substr(1), plural(repelled, "attack"), list_names(attackers)], detail])
	var minutes := maxi(1, int(round((float(card.get("occurredAt", 0)) - float(card.get("startedAt", 0))) / 60000.0)))
	var lasted := "%dm" % minutes if minutes < 60 else ("%dh" % (minutes / 60) if minutes % 60 == 0 else "%dh %dm" % [minutes / 60, minutes % 60])
	var tail := "%s after %s of attacks%s%s" % [target, lasted, _features_note(card.get("capturedFeatures"), "your", "with", variant), " · %d repelled" % repelled if repelled > 0 else ""]
	var taker := who(card.get("capturedBy"))
	return _join(["%s took %s" % [taker, tail] if taker != "" else "Lost %s" % tail, detail])


func _scout(card: Dictionary) -> String:
	var parts: Array = []
	for pair: Array in [["towns", "town"], ["docks", "dock"], ["waystations", "waystation"]]:
		if _n(card.get(pair[0])) > 0:
			parts.append(plural(_n(card.get(pair[0])), pair[1]))
	var sighted: Array = HudScreenBase.as_array(card.get("resourcesSighted"))
	if not sighted.is_empty():
		for entry: Variant in sighted:
			if entry is Dictionary:
				parts.append("%s (%s)" % [HudScreenBase.words(String(entry.get("resource", ""))), plural(_n(entry.get("count")), "tile")])
	elif _n(card.get("resourceTiles")) > 0:
		parts.append(plural(_n(card.get("resourceTiles")), "resource tile"))
	if _n(card.get("planetaryDefenseTiles")) > 0:
		parts.append("Insurgents (%s)" % plural(_n(card.get("planetaryDefenseTiles")), "tile"))
	var empires: Array = HudScreenBase.as_array(card.get("empiresSighted"))
	for i: int in empires.size():
		parts.append("the borders of %s" % who(empires[i]) if i == 0 else who(empires[i]))
	return ", ".join(PackedStringArray(parts))


func _diplomacy(card: Dictionary, now: float) -> String:
	var other_id := String(card.get("counterpartyPlayerId", ""))
	var named := screen.player_name(other_id)
	var other := named if named != "" and named != other_id else String(card.get("counterpartyName", other_id))
	var by_me := String(card.get("byPlayerId", "")) == me
	var event := String(card.get("event", ""))
	var liege := String(HudScreenBase.as_dict(card.get("fealty")).get("liegePlayerId", ""))
	var standing := "DEMAND" if liege == me and liege != "" else ("SWEAR" if liege == other_id and liege != "" else "")
	if standing != "":
		var swear := standing == "SWEAR"
		match event:
			"ALLIANCE_OFFERED":
				if by_me:
					return "You offered %s your fealty" % other if swear else "You demanded %s's fealty" % other
				return "%s demanded your fealty" % other if swear else "%s offered you fealty" % other
			"ALLIANCE_DECLINED":
				if by_me:
					return "You refused to swear fealty to %s" % other if swear else "You refused %s's fealty" % other
				return "%s refused your fealty" % other if swear else "%s refused to swear fealty" % other
			"ALLIANCE_FORMED":
				return "You swore fealty to %s" % other if swear else "%s swore fealty to you" % other
	var hours := _n(card.get("durationHours"))
	var span := " · %dh" % hours if hours > 0 else ""
	var ends := " · ends %s" % relative_day_time(float(card["endsAt"]), now) if card.get("endsAt") is float or card.get("endsAt") is int else ""
	if event == "TRUCE_OFFERED":
		var social := screen.session.social
		span += SocialTruceOffers.open_left(card, me, HudScreenBase.as_array(social.get("truceRequests")) + HudScreenBase.as_array(social.get("outgoingTruceRequests")), now)
	match event:
		"TRUCE_OFFER_EXPIRED": return "Your truce offer to %s expired" % other if by_me else "%s's truce offer expired" % other
		"TRUCE_OFFERED": return "You offered %s a truce%s" % [other, span] if by_me else "%s offered you a truce%s" % [other, span]
		"TRUCE_DECLINED": return "You declined %s's truce offer" % other if by_me else "%s declined your truce offer" % other
		"TRUCE_STARTED": return "%s with %s began%s%s" % ["Court armistice" if bool(card.get("court", false)) else "Truce", other, span, ends]
		"TRUCE_EXTENDED": return "Truce with %s extended%s%s" % [other, " by %dh" % hours if hours > 0 else "", ends]
		"TRUCE_ENDED": return "Truce with %s ended" % other
		"TRUCE_BROKEN": return "You broke the truce with %s" % other if by_me else "%s broke your truce" % other
		"ALLIANCE_OFFERED": return "You offered %s an oath of fealty" % other if by_me else "%s offered you an oath of fealty" % other
		"ALLIANCE_DECLINED": return "You declined %s's oath of fealty" % other if by_me else "%s declined your oath of fealty" % other
		"ALLIANCE_FORMED": return "Oath of fealty with %s sworn" % other
		"ALLIANCE_BROKEN": return "Oath of fealty with %s broken" % other
	return "Diplomacy with %s changed" % other


func _amounts(offer: Variant) -> String:
	var parts: Array = []
	var amounts: Dictionary = HudScreenBase.as_dict(offer)
	for resource: String in SUPPLY:
		if amounts.get(resource) != null and float(amounts[resource]) > 0.0:
			parts.append("%d %s" % [_n(amounts[resource]), HudScreenBase.words(resource).to_lower()])
	return list_names(parts)


func _supply(card: Dictionary, other: String) -> String:
	var got := _amounts(card.get("youGot"))
	var gave := _amounts(card.get("youGave"))
	var what := "%s's supply of %s to you stopped" % [other, got] if got != "" else ("Your supply of %s to %s stopped" % [gave, other] if gave != "" else "Supply deal with %s ended" % other)
	var by_me := String(card.get("byPlayerId", "")) == me
	var why := ""
	match String(card.get("reason", "")):
		"SUSPENDED": why = "the promised supply is unavailable. The deal can resume when supply returns"
		"EXPIRED": why = "its time ran out"
		"ATTACK": why = "you attacked %s" % other if by_me else "%s attacked you" % other
		_: why = "you ended it" if by_me else "%s ended it" % other
	return "%s · %s" % [what, why]
