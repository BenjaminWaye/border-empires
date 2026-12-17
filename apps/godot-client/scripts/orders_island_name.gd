class_name OrdersIslandName
extends Node
## The landmass naming prompt: opens once when every land tile of a
## nameable landmass is garrisoned by us, and sends NAME_ISLAND
## (client-map-name-labels/client-landmass-name-prompt.ts,
## client-landmass-name-dialog.ts, client-island-hold.ts; shared
## island-names.ts for the name rules).

const K := preload("res://scripts/orders_select_kit.gd")
const MIN_LAND := 9
const MAX_CELLS := 60000
const SUBTITLE := "Every acre of %s is garrisoned by your House. Enter a new name for the charts. It stays on the map while you hold most of the land, and fades a day after you lose your grip."

var select: OrdersSelect
var session: LiveSession
var world: WorldData
var labels: Array = []
var _dim := ColorRect.new()
var _card := PanelContainer.new()
var _body := HudKit.column(14)
var _input: LineEdit
var _error: Label
var _island := {}
var _dirty := true
var _checked_at := -10000.0


func setup(hub: OrdersSelect) -> void:
	select = hub
	session = hub.session
	world = hub.world
	_dim.color = Color(0.024, 0.016, 0.008, 0.76)
	_dim.visible = false
	_dim.z_index = 85
	_dim.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	var style := K.panel_bg(K.BRASS_700, 10.0, 20.0, 22.0)
	_card.add_theme_stylebox_override("panel", style)
	_card.add_child(_body)
	_dim.add_child(_card)
	hub.hud.add_child(_dim)
	hub.hud.blockers.append(_dim)
	_dim.get_viewport().size_changed.connect(_place)
	var known: Variant = session.init.get("islandNames", session.init.get("islands", []))
	if known is Array:
		labels = known
	session.raw.connect(_on_raw)
	session.tiles_changed.connect(func(_indices: PackedInt32Array) -> void: _dirty = true)


func _on_raw(type: String, body: Dictionary) -> void:
	if type == "ISLAND_NAMES" and body.get("islands") is Array:
		labels = body["islands"]
		_dirty = true


func escape() -> bool:
	if not _dim.visible:
		return false
	keep()
	return true


func _seen_key(id: String) -> String:
	return "landmass-name:%d:%s" % [world.seed, id]


## "Asked once" lives in the account's server-saved hints
## (markDiscoveryTipSeen: the key joins dismissedHints via SET_HINT_STATE).
func _dismissed() -> Array:
	var list: Variant = SocialState.of(session).hints.get("dismissedHints")
	return list if list is Array else []


func _seen(id: String) -> bool:
	return _seen_key(id) in _dismissed()


func _mark(id: String) -> void:
	var key := _seen_key(id)
	var dismissed := _dismissed().duplicate()
	if key in dismissed:
		return
	dismissed.append(key)
	var social := SocialState.of(session)
	social.hints["dismissedHints"] = dismissed
	social.set_hint_state({"dismissedHints": dismissed})


func _process(_delta: float) -> void:
	var now := Time.get_ticks_msec()
	if not _dirty or _dim.visible or labels.is_empty() or now - _checked_at < 2000.0:
		return
	_dirty = false
	_checked_at = now
	for id: String in held_islands():
		if _seen(id):
			continue
		for label: Variant in labels:
			if label is Dictionary and String(label.get("id", "")) == id:
				if String(label.get("namerId", "")) == session.self_id:
					_mark(id)
				else:
					open(label)
					return


func _settled(index: int) -> bool:
	var state := session.tile(index)
	return String(state.get("ownerId", "")) == session.self_id and String(state.get("ownershipState", "")) == "SETTLED"


## fullyHeldIslandIds: flood each landmass we garrison (land and mountain,
## eight ways, wrapping); held when every land tile on it is ours and
## garrisoned. The id is its first tile in row order.
func held_islands() -> Array[String]:
	var out: Array[String] = []
	var done := {}
	for start: int in session.tiles:
		if done.has(start) or world.terrain[start] != WorldData.TERRAIN_LAND or not _settled(start):
			continue
		var seen := {start: true}
		var queue: Array[int] = [start]
		var ok := true
		var land := 0
		var anchor := start
		var at := 0
		while at < queue.size() and ok:
			var cell := queue[at]
			at += 1
			if world.terrain[cell] == WorldData.TERRAIN_LAND:
				land += 1
				if not _settled(cell):
					ok = false
					break
			anchor = mini(anchor, cell)
			var cx := cell % world.width
			var cy := cell / world.width
			for dy in [-1, 0, 1]:
				for dx in [-1, 0, 1]:
					if dx == 0 and dy == 0:
						continue
					var next := posmod(cy + dy, world.height) * world.width + posmod(cx + dx, world.width)
					var ground := world.terrain[next]
					if seen.has(next) or ground == WorldData.TERRAIN_SEA or ground == WorldData.TERRAIN_COASTAL_SEA:
						continue
					seen[next] = true
					queue.append(next)
			if queue.size() > MAX_CELLS:
				ok = false
		for cell: int in seen:
			done[cell] = true
		if ok and land >= MIN_LAND:
			out.append("%d,%d" % [anchor % world.width, anchor / world.width])
	return out


func open(label: Dictionary) -> void:
	_island = label
	var current := String(label.get("name", ""))
	var view := _dim.get_viewport_rect().size
	K.clear(_body)
	var head := HudKit.column(8)
	var title := K.wrapped("The whole landmass is yours", HudKit.title_font, int(clampf(view.x * 0.04, 32.0, 48.0)), K.BRASS_100, 1.04)
	title.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	head.add_child(title)
	var sub := K.wrapped(SUBTITLE % (current if current != "" else "this landmass"), HudKit.body_font, int(clampf(view.x * 0.02, 18.0, 22.0)), K.SOFT, 1.2)
	sub.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	head.add_child(sub)
	_body.add_child(head)
	_input = FlowKit.field("")
	_input.max_length = 28
	_input.text = current
	_input.custom_minimum_size.y = 64
	_input.text_submitted.connect(func(_text: String) -> void: save())
	_body.add_child(_input)
	_error = K.wrapped("", HudKit.body_font, int(clampf(view.x * 0.02, 18.0, 22.0)), K.SOFT, 1.2)
	_error.visible = false
	_body.add_child(_error)
	var row := HudKit.row(10)
	row.alignment = BoxContainer.ALIGNMENT_END
	var keep_button := K.cancel_button("Keep current name")
	keep_button.size_flags_horizontal = Control.SIZE_SHRINK_END
	keep_button.pressed.connect(keep)
	row.add_child(keep_button)
	var save_button := K.cancel_button("Name Landmass")
	save_button.size_flags_horizontal = Control.SIZE_SHRINK_END
	save_button.pressed.connect(save)
	row.add_child(save_button)
	_body.add_child(row)
	_dim.visible = true
	_input.grab_focus()
	_input.select_all()
	_place.call_deferred()
	get_tree().create_timer(0.05).timeout.connect(_place)


func keep() -> void:
	_mark(String(_island.get("id", "")))
	_dim.visible = false
	_dirty = true


## validateIslandName: "" when the name is allowed.
static func problem(name: String) -> String:
	if name.length() < 3:
		return "Landmass name must be at least 3 characters."
	if name.length() > 28:
		return "Landmass name must be at most 28 characters."
	var allowed := RegEx.create_from_string("^[\\p{L}\\p{N} '’-]+$")
	if allowed.search(name) == null:
		return "Landmass name may only contain letters, numbers, spaces, apostrophes, and hyphens."
	return ""


func save() -> void:
	if not _dim.visible:
		return
	var name := " ".join(_input.text.strip_edges().split(" ", false))
	var why := problem(name)
	if why != "":
		_error.text = why
		_error.visible = true
		_place.call_deferred()
		return
	var id := String(_island.get("id", ""))
	var parts := id.split(",")
	if parts.size() != 2:
		return
	# The name shows on the map once the server sends ISLAND_NAMES back.
	session.send("NAME_ISLAND", {"x": int(parts[0]), "y": int(parts[1]), "name": name})
	_mark(id)
	_dim.visible = false
	_dirty = true


func _place() -> void:
	if not _dim.visible:
		return
	var view := _dim.get_viewport_rect().size
	var width := minf(420.0, view.x - 32.0)
	_card.size = Vector2(width, 0)
	_card.reset_size()
	_card.size.x = width
	_card.position = ((view - _card.size) * 0.5).floor()
