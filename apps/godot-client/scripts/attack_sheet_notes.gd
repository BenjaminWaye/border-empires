class_name AttackSheetNotes
extends RichTextLabel
## The notes under an attack's or march's win chance (client-attack-sheet-notes.ts):
## the price first, then only what can cost the player something, marked and amber,
## then the rest on one quiet line. As a node it draws them; `raw` keeps the plain text.

const MARK := "⚠ "
const INK := Color("bda880")
const WARNING_INK := Color("f0a447")
const FUNDING_RADIUS := 10
## BARBARIAN_CAPTURE_PLUNDER_GOLD, and what Pacification Routines adds.
const CAMP_COIN := 10
const PACIFICATION_COIN := 25

var raw := ""


func _init(size := 11) -> void:
	bbcode_enabled = true
	fit_content = true
	scroll_active = false
	autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_theme_font_override("normal_font", HudKit.mono_font)
	add_theme_font_size_override("normal_font_size", size)
	add_theme_color_override("default_color", INK)


func show_notes(notes: String) -> void:
	visible = notes != ""
	if notes == raw:
		return
	raw = notes
	var lines: Array = Array(notes.split("\n")).map(func(line: String) -> String:
		var safe := line.replace("[", "[lb]")
		return "[color=#%s]%s[/color]" % [WARNING_INK.to_html(false), safe] if line.begins_with(MARK) else safe)
	text = "\n".join(lines)


## attackSheetNotes.
static func compose(lead: Array, warnings: Array, facts: Array) -> String:
	var lines := _lines(lead)
	for line: String in _lines(warnings):
		lines.append(line if line.begins_with(MARK) else MARK + line)
	var quiet := " · ".join(_lines(facts))
	if quiet != "":
		lines.append(quiet)
	return "\n".join(lines)


static func _lines(texts: Array) -> Array:
	var out: Array = []
	for part: String in texts:
		out.append_array(Array(part.split("\n", false)))
	return out


## marchingFlagDrainNote: paid strike by strike, each from one unbesieged flag in range.
## `strikes`: [{target, from, commit}] in tile indices.
static func drain_line(gate: OrdersAttackGate, session: LiveSession, width: int, strikes: Array) -> String:
	var flags := gate.orders.state.own_flags().filter(func(flag: int) -> bool: return not gate.under_siege(flag))
	if not flags.any(gate._saves):
		return ""
	var left := {}
	for flag: int in flags:
		left[flag] = gate.available_at(flag)
	for strike: Dictionary in strikes:
		# A tile deeper in the region is reached in a later wave, from about where it stands.
		var from := int(strike["from"]) if int(strike["from"]) >= 0 else int(strike["target"])
		var in_range := flags.filter(func(flag: int) -> bool: return gate.distance(flag, from) <= FUNDING_RADIUS)
		if in_range.is_empty():
			continue
		in_range.sort_custom(func(a: int, b: int) -> bool:
			return gate.distance(a, from) < gate.distance(b, from) if gate._saves(a) == gate._saves(b) else gate._saves(b))
		var commit := int(strike["commit"])
		var full := in_range.filter(func(flag: int) -> bool: return int(left[flag]) >= commit)
		# With none full enough, the attack waits on the first of them to fill.
		var payer := int((in_range if full.is_empty() else full)[0])
		left[payer] = maxi(0, int(left[payer]) - commit)
		var muster: Dictionary = session.tile(payer).get("muster", {})
		if not gate._saves(payer) or int(muster.get("targetY", -1)) * width + int(muster.get("targetX", -1)) == int(strike["target"]):
			continue
		if not (muster.has("targetX") and muster.has("targetY")):
			return "May draw on your flag marching"
		return "May draw on your flag marching to (%d, %d)" % [int(muster["targetX"]), int(muster["targetY"])]
	return ""


## rivalReachLandNote. `targets`: tile dictionaries.
static func reach_line(session: LiveSession, targets: Array) -> String:
	var owners := {}
	var held := 0
	for tile: Dictionary in targets:
		var rival := String(tile.get("reachOwnerId", ""))
		if rival in ["", session.self_id] or rival.begins_with("barbarian") or TileActionCosts.ignores_reach(tile) or tile.get("naturalWonder") is Dictionary:
			continue
		owners[rival] = true
		held += 1
	if held == 0:
		return ""
	var whose := "rival"
	if owners.size() == 1:
		var rival := String(owners.keys()[0])
		var name := session.name_of(rival)
		whose = "rival" if name in ["", rival] else name + "'s"
	var which := "Can't" if held == targets.size() else "%d of %d tiles can't" % [held, targets.size()]
	return "%s be garrisoned until %s towns and beacons there fall" % [which, whose]


## campRewardNote (client-camp-reward-note.ts): "Camp taken: +10 coin". `targets`: tile indices.
static func camp_line(session: LiveSession, targets: Array) -> String:
	var camps := targets.filter(func(target: int) -> bool:
		var tile: Dictionary = session.tile(target)
		return String(tile.get("ownerId", "")).begins_with("barbarian-") and String(tile.get("ownershipState", "")) == "SETTLED").size()
	if camps == 0:
		return ""
	var domains: Variant = session.player.get("domainIds")
	var each := CAMP_COIN + (PACIFICATION_COIN if domains is Array and "afc-vanguard-1" in domains else 0)
	return "%s taken: +%d coin" % ["Camp" if camps == 1 else "%d camps" % camps, camps * each]
