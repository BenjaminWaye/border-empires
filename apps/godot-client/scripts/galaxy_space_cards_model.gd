class_name GalaxySpaceCardsModel
extends RefCounted
## Which cards a Duke holds, word for word from the web's
## client-space-cards/space-cards-model.ts and space-cards-standings.ts. Every
## card is derived from the Duke status the gateway sent; an action is the POST
## the web's Duke API makes for it ({path, payload, movesOn}).

const F = preload("res://scripts/galaxy_format.gd")
const MAX_HAND := 5
const NO_COST := "No cost"
const BODY_LABEL := {"GAS_GIANT": "gas giant", "ASTEROID_BELT": "belt", "ICE_MOON": "ice moon"}
const BLOCKED := {"SLOT_BUSY": "Already building", "FIGHTER_CAP": "3 Fighters is the most", "PROBE_STOCK_CAP": "3 Probes is the most", "NOTHING_TO_REPAIR": "Nothing to repair"}
const ROOT := "/hq/galaxy/duke"


static func is_spend(cost: String) -> bool:
	return cost != NO_COST and not cost.begins_with("Takes ")


static func _hours(ms: float) -> String:
	return "%dh" % maxi(1, int(round(ms / 3600000.0)))


static func _system_path(season_id: String, tail: String) -> String:
	return "%s/systems/%s/%s" % [ROOT, season_id.uri_encode(), tail]


static func _build(season_id: String, body: Dictionary) -> Dictionary:
	return {"path": _system_path(season_id, "build"), "payload": body}


static func _card(fields: Dictionary) -> Dictionary:
	var card := {"badge": null, "badgeTitle": null, "urgent": false, "free": false, "alt": null, "disabledReason": null}
	card.merge(fields, true)
	return card


static func _blocked(option: Dictionary) -> Variant:
	return String(BLOCKED.get(String(option["blockedBy"]), "Not available")) if option.get("blockedBy") != null else null


static func _first(not_ready: Variant, otherwise: Variant) -> Variant:
	return not_ready if not_ready != null else otherwise


static func _politics(status: Dictionary) -> Dictionary:
	return status["politics"] if status.get("politics") is Dictionary else {}


static func reaction_cards(status: Dictionary, now: float) -> Array:
	var cards: Array = []
	if String(status["court"].get("offer", {}).get("status", "")) == "PENDING":
		cards.append(_card({"id": "offer", "icon": "court", "title": "Court protection", "gain": "30 days safe", "cost": "No wagers 90d", "verb": "Accept", "free": true, "badge": "Free", "action": {"path": ROOT + "/court-offer", "payload": {"accept": true}, "movesOn": false}, "alt": {"verb": "Decline", "action": {"path": ROOT + "/court-offer", "payload": {"accept": false}, "movesOn": false}}}))
	var writ: Variant = _politics(status).get("writ")
	if writ is Dictionary:
		var strike := String(writ["kind"]) == "STRIKE"
		cards.append(_card({"id": "writ", "icon": "scroll", "title": "Writ: raid %s" % String(writ["targetLabel"] if writ.get("targetLabel") != null else "a rival") if strike else "Writ: a Fighter", "gain": "Free raid" if strike else "Free Fighter", "cost": "Court +3", "verb": "Take", "free": true, "badge": F.duration(float(writ["expiresAt"]) - now), "action": {"path": ROOT + "/writ", "payload": {"accept": true}, "movesOn": false}, "alt": {"verb": "Refuse", "action": {"path": ROOT + "/writ", "payload": {"accept": false}, "movesOn": false}}}))
	return cards


static func _with_reactions(cards: Array, reactions: Array) -> Array:
	var urgent := cards.filter(func(c: Dictionary) -> bool: return c["urgent"])
	var rest := cards.filter(func(c: Dictionary) -> bool: return not c["urgent"])
	return (urgent + reactions + rest).slice(0, MAX_HAND)


static func decree_cards(status: Dictionary, now: float) -> Array:
	var decree: Dictionary = status.get("decree", {})
	var not_ready: Variant = null
	if not bool(decree.get("ready", false)):
		not_ready = "Next decree in %s" % F.duration((float(decree["readyAt"]) if decree.get("readyAt") != null else now) - now)
	var politics := _politics(status)
	var influence := float(status["influence"])
	var court: Dictionary = status["court"]
	var cards: Array = []
	if bool(politics.get("favor", {}).get("revoked", false)):
		var lender := {}
		for system: Dictionary in status.get("systems", []):
			if lender.is_empty() and system.get("fighters", []).any(func(hull: Variant) -> bool: return float(hull) > 0.0):
				lender = system
		cards.append(_card({"id": "lend", "icon": "lend", "title": "Lend a Fighter", "gain": "Court's Favor back", "cost": "1 Fighter · 7d", "verb": "Lend", "urgent": true, "action": {"path": _system_path(String(lender.get("seasonId", "")), "lend"), "payload": {}}, "disabledReason": _first(not_ready, null if not lender.is_empty() else "No Fighter at home to lend")}))
	var rivals: Array = politics.get("rivals", [])
	var target := {}
	for rival: Dictionary in rivals:
		if target.is_empty() and bool(rival.get("revoked", false)):
			target = rival
	if target.is_empty() and not rivals.is_empty():
		target = rivals[0]
	if not politics.is_empty() and not target.is_empty() and not (politics.get("grievance") is Dictionary):
		var price := float(target["grievanceCost"])
		cards.append(_card({"id": "declare:%s" % target["seasonId"], "icon": "flag", "title": "Grievance: %s" % target["label"], "gain": "%d Domain / hit" % (6 if bool(target.get("revoked", false)) else 3), "cost": NO_COST if price == 0.0 else "%s Influence" % F.n(price), "verb": "Declare", "action": {"path": ROOT + "/grievance", "payload": {"targetSeasonId": target["seasonId"]}}, "disabledReason": _first(not_ready, "Not enough Influence" if influence < price else null)}))
	var wager := minf(10.0, floorf(influence / 5.0) * 5.0)
	var min_wager := float(court["minWager"])
	var locked: Variant = null
	if not bool(court.get("canMoveAgainstCourt", false)):
		locked = "Locked by the Court"
	elif influence < min_wager:
		locked = "Needs %s Influence" % F.n(min_wager)
	cards.append(_card({"id": "wager", "icon": "crown", "title": "Weaken the Court", "gain": "%s Domain" % F.n(maxf(1.0, wager / 5.0)), "cost": "%s Influence" % F.n(maxf(min_wager, wager)), "verb": "Wager", "action": {"path": ROOT + "/court/move", "payload": {"influence": maxf(min_wager, wager)}}, "disabledReason": _first(not_ready, locked)}))
	cards.append(_card({"id": "hold", "icon": "court", "title": "Hold Court", "gain": "1 Influence", "cost": NO_COST, "verb": "Hold", "action": {"path": ROOT + "/court/hold", "payload": {}}, "disabledReason": not_ready}))
	return _with_reactions(cards, reaction_cards(status, now))


static func _option(system: Dictionary, kind: String) -> Dictionary:
	for option: Dictionary in system.get("options", []):
		if option["kind"] == kind:
			return option
	return {"durationMs": 0, "blockedBy": "MISSING"}


static func order_cards(status: Dictionary, season_id: String, now: float) -> Array:
	var s := {}
	for system: Dictionary in status.get("systems", []):
		if system["seasonId"] == season_id:
			s = system
	if s.is_empty():
		return []
	var order: Dictionary = s["order"]
	var not_ready: Variant = null
	if not bool(order.get("ready", false)):
		not_ready = "Next order in %s" % F.duration((float(order["readyAt"]) if order.get("readyAt") != null else now) - now)
	var defended: bool = s.get("fighters", []).any(func(hull: Variant) -> bool: return float(hull) > 0.0)
	var threat: Variant = null
	if s.get("incursionArrivesAt") != null and not defended:
		var left := float(s["incursionArrivesAt"]) - now
		threat = "Now" if left <= 0.0 else F.duration(left)
	var fighter := _option(s, "FIGHTER")
	var cards: Array = [_card({"id": "fighter", "icon": "shield", "title": "Defend %s" % s["label"] if threat != null else "Build Fighter", "gain": "Blocks raids", "cost": "Takes %s" % _hours(float(fighter["durationMs"])) if threat != null else NO_COST, "badge": threat if threat != null else _hours(float(fighter["durationMs"])), "badgeTitle": ("Raid lands in %s" % ("moments" if threat == "Now" else threat)) if threat != null else null, "urgent": threat != null, "verb": "Build", "action": _build(season_id, {"kind": "FIGHTER"}), "disabledReason": _first(not_ready, _blocked(fighter))})]
	if float(s["stability"]) < 100.0:
		cards.append(_card({"id": "fortify", "icon": "wall", "title": "Fortify", "gain": "%s Stability" % F.n(s.get("fortify", {}).get("stability", 0)), "cost": NO_COST, "badge": "Instant", "urgent": int(s["hitsRemaining"]) <= 2, "verb": "Fortify", "action": _build(season_id, {"kind": "FORTIFY"}), "disabledReason": not_ready}))
	var intel := {}
	for entry: Dictionary in status.get("intel", []):
		intel[entry["seasonId"]] = entry
	var politics := _politics(status)
	var rivals: Array = politics.get("rivals", [])
	if defended:
		var known_rivals := rivals.filter(func(r: Dictionary) -> bool: return intel.has(r["seasonId"])).slice(0, 2)
		for rival: Dictionary in known_rivals:
			var known: Dictionary = intel[rival["seasonId"]]
			var on_grievance: bool = politics.get("grievance") is Dictionary and politics["grievance"].get("targetSeasonId") == rival["seasonId"]
			cards.append(_card({"id": "raid:%s" % rival["seasonId"], "icon": "sword", "title": "Raid %s" % rival["label"], "gain": "3 Domain" if on_grievance else "Hit their Stability", "cost": "1 Fighter" if known.get("defenderHull") == null else "Guarded %s%%" % F.n(known["defenderHull"]), "verb": "Launch", "action": {"path": _system_path(season_id, "order"), "payload": {"kind": "RAID", "targetSeasonId": rival["seasonId"]}}, "disabledReason": not_ready}))
	if int(s.get("probeStock", 0)) > 0 and not rivals.is_empty():
		var unseen: Dictionary = rivals[0]
		for rival: Dictionary in rivals:
			if not intel.has(rival["seasonId"]):
				unseen = rival
				break
		cards.append(_card({"id": "probe:%s" % unseen["seasonId"], "icon": "eye", "title": "Scout %s" % unseen["label"], "gain": "See their defence", "cost": "1 Probe", "verb": "Launch", "action": {"path": _system_path(season_id, "order"), "payload": {"kind": "PROBE", "targetSeasonId": unseen["seasonId"]}}, "disabledReason": not_ready}))
	var refit := _option(s, "REFIT")
	if refit.get("blockedBy") == null:
		cards.append(_card({"id": "refit", "icon": "wrench", "title": "Refit", "gain": "Fighters to 100%", "cost": NO_COST, "badge": _hours(float(refit["durationMs"])), "verb": "Refit", "action": _build(season_id, {"kind": "REFIT"}), "disabledReason": not_ready}))
	for body: Dictionary in s.get("bodies", []):
		if not (body.get("option") is Dictionary):
			continue
		var option: Dictionary = body["option"]
		var index := int(body["index"])
		if body.get("baseOption") is Dictionary:
			var base: Dictionary = body["baseOption"]
			cards.append(_card({"id": "base:%d" % index, "icon": "flag", "title": "Base on the %s" % BODY_LABEL.get(String(body["kind"]), "body"), "gain": "Unlocks %s" % option["label"], "cost": NO_COST, "badge": _hours(float(base["durationMs"])), "verb": "Establish", "action": _build(season_id, {"kind": "BASE", "bodyIndex": index}), "disabledReason": _first(not_ready, _blocked(base))}))
		else:
			cards.append(_card({"id": "develop:%d" % index, "icon": "planet", "title": String(option["label"]), "gain": String(option["summary"]).split(":")[0].trim_prefix("+"), "cost": "1 Influence / Cycle" if bool(s.get("freeDevelopmentUsed", false)) else NO_COST, "badge": _hours(float(option["durationMs"])), "verb": "Build", "action": _build(season_id, {"kind": "DEVELOP", "bodyIndex": index}), "disabledReason": _first(not_ready, _blocked(option))}))
	var probe := _option(s, "PROBE")
	cards.append(_card({"id": "probe-build", "icon": "probe", "title": "Build Probe", "gain": "Scout a rival", "cost": NO_COST, "badge": _hours(float(probe["durationMs"])), "verb": "Build", "action": _build(season_id, {"kind": "PROBE"}), "disabledReason": _first(not_ready, _blocked(probe))}))
	# Urgent first, then playable before blocked; order otherwise kept (a stable sort).
	var ranked: Array = []
	for group: int in 4:
		for card: Dictionary in cards:
			if (0 if card["urgent"] else 2) + (1 if card["disabledReason"] != null else 0) == group:
				ranked.append(card)
	return ranked.slice(0, MAX_HAND)


## The next system with an order ready after `after` ("" is the galaxy), else "".
static func next_stop(status: Dictionary, after: String) -> String:
	var systems: Array = status.get("systems", [])
	var start := 0
	for i in systems.size():
		if after != "" and systems[i]["seasonId"] == after:
			start = i + 1
	for i in systems.size():
		var s: Dictionary = systems[(start + i) % systems.size()]
		if bool(s["order"].get("ready", false)) and s["seasonId"] != after:
			return String(s["seasonId"])
	return ""


static func standing_rows(status: Dictionary) -> Array:
	var rivals: Array = _politics(status).get("rivals", []).duplicate()
	rivals.sort_custom(func(a: Dictionary, b: Dictionary) -> bool: return float(a["weight"]) > float(b["weight"]))
	var rows: Array = []
	for rival: Dictionary in rivals:
		rows.append({"label": String(rival["label"]), "weight": float(rival["weight"]), "me": false, "isAi": bool(rival.get("isAi", false))})
	rows.insert(clampi(int(status["meters"]["rank"]) - 1, 0, rows.size()), {"label": "You", "weight": float(status["meters"]["domainWeight"]), "me": true, "isAi": false})
	for i in rows.size():
		rows[i]["rank"] = i + 1
	return rows


static func smoke_reason(status: Dictionary, season_id: String, now: float) -> String:
	for hit: Dictionary in (status.get("recentHits") if status.get("recentHits") is Array else []):
		if hit["seasonId"] == season_id:
			var ago := "%s ago" % F.duration(now - float(hit["at"]))
			if String(hit.get("by", "")) == "WARDEN":
				return "Smoking: Wardens got through %s and cost it 20 Stability." % ago
			return "Smoking: a rival's raid got through %s and cost it 20 Stability." % ago
	return ""
