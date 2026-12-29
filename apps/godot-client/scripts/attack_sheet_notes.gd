class_name AttackSheetNotes
extends RichTextLabel
## The notes under an attack's or march's win chance (client-attack-sheet-notes.ts):
## the price first, then only what can cost the player something, marked and amber,
## then the rest on one quiet line. As a node it draws them; `raw` keeps the plain text.

const MARK := "⚠ "
const INK := Color("bda880")
const WARNING_INK := Color("f0a447")
const FUNDING_RADIUS := 10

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


## marchingFlagDrainNote. `strikes`: [{target, from, commit}] in tile indices.
static func drain_line(gate: OrdersAttackGate, session: LiveSession, width: int, strikes: Array) -> String:
	var need := 0
	for strike: Dictionary in strikes:
		need += maxi(0, int(strike["commit"]))
	var others := 0
	var saving := {}
	for flag: int in gate.orders.state.own_flags():
		if not strikes.any(func(s: Dictionary) -> bool: return int(s["from"]) >= 0 and gate.distance(flag, int(s["from"])) <= FUNDING_RADIUS):
			continue
		var muster: Dictionary = session.tile(flag).get("muster", {})
		var aim := int(muster.get("targetY", -1)) * width + int(muster.get("targetX", -1))
		if not gate._saves(flag):
			others += gate.available_at(flag)
		elif saving.is_empty() and gate.available_at(flag) >= 1 and not strikes.any(func(s: Dictionary) -> bool: return int(s["target"]) == aim):
			saving = muster
	if saving.is_empty() or others >= need:
		return ""
	if not (saving.has("targetX") and saving.has("targetY")):
		return "May draw on your flag marching"
	return "May draw on your flag marching to (%d, %d)" % [int(saving["targetX"]), int(saving["targetY"])]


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
	var name := "rival"
	if owners.size() == 1:
		var rival := String(owners.keys()[0])
		name = session.name_of(rival)
		name = "Enemy" if name in ["", rival] else name
	var inside := "Inside" if held == targets.size() else "%d of %d tiles inside" % [held, targets.size()]
	return "%s %s Reach · can't be garrisoned until their towns and beacons there fall" % [inside, name]
