class_name FlowRecap
extends Node
## The Last Contest Recap (client-last-contest-recap/client-last-contest-recap.ts)
## and the unsealed House Charges of a crowned contest
## (client-house-charges/client-house-charge-reveal.ts): two read-only
## fetches the season-end plate shows.

const KIND_LABELS := {"CHARTER": "Charter of Passage", "SEAT": "Founding of a Seat", "SURVEY": "Survey Claim", "DESERT": "Garrison the Desert", "TUNDRA": "Garrison the Tundra", "RELIC": "Reawakening", "CORRECTION": "Writ of Correction", "METROPOLIS": "Founding of the Three Seats"}

var flow: FlowGame
## The archived recap is on screen (no live winner to show instead).
var open := false
## "", "loading", "ready", "empty", "error".
var load_state := ""
var data := {}
## House Charges of the live crowned contest: the key they were fetched for,
## and "loading", "missing" or the reply.
var charges_key := ""
var charges: Variant = "loading"


func open_recap() -> void:
	open = true
	if load_state in ["", "error"]:
		_load()


func close_recap() -> void:
	open = false


func _load() -> void:
	load_state = "loading"
	var reply := await FlowHttp.json(self, HTTPClient.METHOD_GET, FlowHttp.origin(flow) + "/seasons/last-recap")
	var body: Variant = reply["json"]
	if int(reply["status"]) != 200 or not (body is Dictionary) or body.get("ok") != true:
		load_state = "error"
	elif body.get("recap") is Dictionary and body["recap"].get("winner") is Dictionary:
		data = body["recap"]
		load_state = "ready"
	else:
		load_state = "empty"


static func status_text(state: String) -> String:
	return {"loading": "Loading the last Sector Contest's recap…", "empty": "No finished Sector Contest has a recap yet.", "error": "Couldn't load the last Sector Contest's recap. Check your connection and try again."}.get(state, "")


## Victory paths without the live-only progress fields.
func objectives() -> Array:
	var out := []
	for entry: Variant in data.get("seasonVictory", []) if data.get("seasonVictory") is Array else []:
		if entry is Dictionary:
			var copy: Dictionary = entry.duplicate()
			copy.erase("selfProgressLabel")
			copy.erase("holdRemainingSeconds")
			out.append(copy)
	return out


func standings() -> Array:
	return data.get("finalStandings") if data.get("finalStandings") is Array else []


# -- House Charges ------------------------------------------------------------------

## Fetches every House's charges once per crowned contest.
func ensure_charges(key: String) -> void:
	if key == charges_key:
		return
	charges_key = key
	charges = "loading"
	var reply := await FlowHttp.json(self, HTTPClient.METHOD_GET, FlowHttp.api_origin(FlowSettingsPages.ws_url(flow)) + "/hq/house-charges/season/latest")
	if key != charges_key:
		return
	var body: Variant = reply["json"]
	charges = body if int(reply["status"]) == 200 and body is Dictionary and body.get("houses") is Array else "missing"


## Self first, then most charges held, then by name.
static func sorted_houses(houses: Array, self_id: String) -> Array:
	var list := houses.filter(func(house: Variant) -> bool: return house is Dictionary and house.get("charges") is Array)
	var held := func(house: Dictionary) -> int: return (house["charges"] as Array).filter(func(charge: Variant) -> bool: return charge is Dictionary and charge.get("held") == true).size()
	list.sort_custom(func(a: Dictionary, b: Dictionary) -> bool:
		var a_self := String(a.get("playerId", "")) == self_id
		var b_self := String(b.get("playerId", "")) == self_id
		if a_self != b_self:
			return a_self
		if held.call(a) != held.call(b):
			return held.call(a) > held.call(b)
		return String(a.get("playerName", "")).naturalnocasecmp_to(String(b.get("playerName", ""))) < 0)
	return list


func charges_panel(phone: bool) -> Control:
	var column := FlowKit.column(10)
	if charges is String and charges == "loading":
		column.add_child(_note("Unsealing every House's charges…"))
		return column
	var houses: Array = sorted_houses(charges["houses"], flow.session.self_id) if charges is Dictionary else []
	var fulfilled := 0
	for house: Dictionary in houses:
		fulfilled += (house["charges"] as Array).filter(func(charge: Variant) -> bool: return charge is Dictionary and charge.get("held") == true).size()
	if houses.is_empty():
		column.add_child(_note("No House Charges were recorded for this Sector Contest."))
		return column
	column.add_child(FlowSeasonEndTabs.panel_title("House Charges unsealed"))
	column.add_child(_note("Every House's secret charges, and whether it still held them when the winner was crowned. %d charge%s fulfilled; each became a card in its House's profile." % [fulfilled, "" if fulfilled == 1 else "s"]))
	for house: Dictionary in houses:
		var is_self := String(house.get("playerId", "")) == flow.session.self_id
		var frame := FlowKit.panel(FlowKit.box(Color(1, 1, 1, 0.04), Color(217 / 255.0, 178 / 255.0, 92 / 255.0, 0.6) if is_self else Color.TRANSPARENT, 8, 1 if is_self else 0, 10, 8))
		var inside := FlowKit.column(3)
		frame.add_child(inside)
		var head := FlowKit.row(8)
		var player_id := String(house.get("playerId", ""))
		head.add_child(FlowKit.badge(flow.name_of(player_id, String(house.get("playerName", ""))), flow.color_of(player_id), 14, FlowKit.SE_PARCH))
		var list: Array = house["charges"]
		var held := list.filter(func(charge: Variant) -> bool: return charge is Dictionary and charge.get("held") == true).size()
		head.add_child(FlowKit.text("%d/%d" % [held, list.size()], FlowKit.spectral, 14, Color(FlowKit.SE_PARCH, 0.8)))
		inside.add_child(FlowKit.pad(head, 0, 0, 0, 1))
		for charge: Variant in list:
			if not (charge is Dictionary):
				continue
			var kept: bool = charge.get("held") == true
			var line := FlowKit.row(8)
			line.modulate.a = 1.0 if kept else 0.65
			if not phone:
				var kind := FlowKit.text(String(KIND_LABELS.get(String(charge.get("kind", "")), String(charge.get("kind", "")))), FlowKit.spectral, 11, Color(FlowKit.SE_PARCH, 0.75), 0.04, true)
				kind.custom_minimum_size.x = 117
				kind.clip_text = true
				line.add_child(kind)
			var title := FlowKit.text(String(charge.get("title", "")), FlowKit.spectral, 13, FlowKit.SE_PARCH)
			title.size_flags_horizontal = Control.SIZE_EXPAND_FILL
			title.clip_text = true
			title.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
			line.add_child(title)
			line.add_child(FlowKit.text("Held · %s h" % FlowKit.number(float(charge.get("hoursHeld", 0))) if kept else "Not held", FlowKit.spectral, 13, Color("8fd18a") if kept else FlowKit.SE_PARCH))
			inside.add_child(line)
		column.add_child(frame)
	return column


func _note(text: String) -> Label:
	return FlowKit.wrap(FlowKit.text(text, FlowKit.spectral, 13, Color(FlowKit.SE_PARCH, 0.85)))
