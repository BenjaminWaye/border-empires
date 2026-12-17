class_name OccupationSurvey
extends RefCounted
## Town-survey clues (client-occupation-survey.ts occupationSurveyController):
## OCCUPATION_SURVEY event-log entries, at most one per resource, dropped
## once the resource's Manifest is researched. A clue the player has not
## acknowledged waits for its map pin; the pin's tap opens its card
## ("Town survey completed", "View survey" / "Got it"), which acknowledges
## it. The Town Captured card lists the clues it secured and reads them.
## The login's event log only records clues; later ones are presented.

const TECH_BY_RESOURCE := {"TITANIUM": "masonry", "UMBRITE": "leatherworking", "GEMS": "crystal-lattices"}
const RESOURCE_LABEL := {"TITANIUM": "Titanium", "UMBRITE": "Umbrite", "GEMS": "Crystal"}

var cards: FullscreenCards
## resource -> report {id, resource, signature, x, y, bearing, text}.
var reports := {}
var _seen_ids := {}
var _active := {}
var _queue: Array = []
var _capture_open := false
var _card: OccupationSurveyCard


func _init(owner: FullscreenCards) -> void:
	cards = owner


## The login's event log, read before this was attached: kept, not shown.
func seed() -> void:
	for entry: Variant in cards.session.player.get("eventLog", []):
		if entry is Dictionary:
			record(entry, false)


func take(type: String, body: Dictionary) -> void:
	match type:
		"INIT":
			var player: Dictionary = body.get("player", {})
			(func() -> void:
				for entry: Variant in player.get("eventLog", []):
					if entry is Dictionary:
						record(entry, false)).call_deferred()
		"PLAYER_UPDATE":
			for entry: Variant in body.get("eventLog", []):
				if entry is Dictionary:
					record(entry, true)


static func report_of(entry: Dictionary) -> Dictionary:
	if entry.get("type") != "OCCUPATION_SURVEY" or not RESOURCE_LABEL.has(String(entry.get("surveyResource", ""))) or String(entry.get("surveySignature", "")) == "":
		return {}
	if not entry.has("surveyX") or not entry.has("surveyY") or String(entry.get("bearing", "")) == "" or String(entry.get("distanceBand", "")) == "" or String(entry.get("confidence", "")) == "":
		return {}
	return {"id": String(entry.get("id", "")), "resource": String(entry["surveyResource"]), "signature": String(entry["surveySignature"]),
		"x": int(entry["surveyX"]), "y": int(entry["surveyY"]), "bearing": String(entry["bearing"]), "text": String(entry.get("text", ""))}


func _revealed(resource: String) -> bool:
	return cards.session.has_tech(String(TECH_BY_RESOURCE.get(resource, "")))


## record: `present` false keeps the clue without a pin.
func record(entry: Dictionary, present: bool) -> void:
	var report := report_of(entry)
	if report.is_empty() or _seen_ids.get(report["resource"]) == report["id"]:
		return
	_seen_ids[report["resource"]] = report["id"]
	if _revealed(report["resource"]):
		return
	reports[report["resource"]] = report
	if not present or cards.read("survey-dismissed", "%s:%s" % [cards.session.self_id, report["resource"]], "") == report["id"]:
		return
	if _active.is_empty():
		_active = report
		return
	for i in _queue.size():
		if _queue[i]["resource"] == report["resource"]:
			_queue[i] = report
			return
	_queue.append(report)


## Clues for the capture card, without revealed resources.
func current_reports() -> Array:
	var out: Array = []
	for resource: String in reports:
		if not _revealed(resource):
			out.append(reports[resource])
	return out


## Clues waiting for their pin (none while another card is up or waiting).
func pending_reports() -> Array:
	if _capture_open or cards.popup_blocked() or (_card == null and (cards.active_key() != "" or cards.queued() > 0)):
		return []
	var out: Array = [] if _active.is_empty() else [_active]
	out.append_array(_queue)
	return out.filter(func(report: Dictionary) -> bool: return not _revealed(report["resource"]))


## A pin tap: that clue's card.
func open(report_id: String) -> void:
	if _capture_open:
		return
	for i in _queue.size():
		if _queue[i]["id"] == report_id:
			var report: Dictionary = _queue[i]
			_queue.remove_at(i)
			if not _active.is_empty():
				_queue.push_front(_active)
			_active = report
			break
	if _active.get("id") != report_id or is_instance_valid(_card):
		return
	if cards.active_key() != "" or cards.queued() > 0:
		return
	var card := OccupationSurveyCard.make(self, _active)
	if cards.try_claim("occupation-survey", card, true):
		_card = card


## View survey / Got it / Esc: remembered, and the next clue waits for its pin.
func acknowledge(report: Dictionary) -> void:
	cards.write("survey-dismissed", "%s:%s" % [cards.session.self_id, report["resource"]], report["id"])
	_card = null
	if _active.get("id") == report["id"]:
		_active = {} if _queue.is_empty() else _queue.pop_front()


func view(report: Dictionary) -> void:
	var world := cards.session.world
	cards.game.fly_to(world.index_of(int(report["x"]), int(report["y"])))


## The popup gate closed the map (the Chronicle, a dialog): the clue's
## card goes, still unread, and its pin comes back after.
func close_quietly() -> void:
	if is_instance_valid(_card):
		_card.dismiss_quietly()
	_card = null


func begin_capture() -> void:
	_capture_open = true
	if is_instance_valid(_card):
		_card.dismiss_quietly()
		_card = null


## The capture card closed: the clues it listed are read.
func end_capture(shown: Array) -> void:
	_capture_open = false
	for report: Dictionary in shown:
		cards.write("survey-dismissed", "%s:%s" % [cards.session.self_id, report["resource"]], report["id"])
		for i in range(_queue.size() - 1, -1, -1):
			if _queue[i]["id"] == report["id"]:
				_queue.remove_at(i)
		if _active.get("id") == report["id"]:
			_active = {} if _queue.is_empty() else _queue.pop_front()
