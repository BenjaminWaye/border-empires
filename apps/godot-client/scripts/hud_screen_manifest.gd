class_name HudScreenManifest
extends HudScreenBase
## Manifest (web: the "Manifest" bubble; client-hud-v2-manifest.ts): the tree
## of lanes by tier, the state legend, and a fixed detail panel for the picked
## Manifest with its Commission button.

## RECOMMENDED_FIRST_MANIFEST_ID: the guide's pick opens first.
const FIRST_PICK := "trade"
## Long enough to drop the second tap of a double tap (SCREEN_OPENED_GRACE_MS).
const OPENED_GRACE_MS := 800.0

var _selected := ""
var _closed: Array = []
var _pending := ""
var _pending_at := 0.0
var _opened_at := -OPENED_GRACE_MS
var _scroll: ScrollContainer
var _scroll_at := Vector2.ZERO
var _wired := false
## Just opened: the tree goes to the item its card shows (revealManifestSelection).
var _reveal := false


func title() -> String:
	return "Manifest"


func hint() -> String:
	return "Research · paid in coin"


func note() -> String:
	return HudScreenManifestData.head_note(_techs(), _owned())


func note_rich() -> String:
	return HudScreenManifestData.head_note(_techs(), _owned(), true)


func fills() -> bool:
	return true


func max_width() -> float:
	return 0.0


func listens() -> Array:
	return ["tech", "player"]


func interval() -> float:
	return 1.0 if _pending != "" else 0.0


func opened() -> void:
	_opened_at = Time.get_ticks_msec()
	_scroll = null
	_reveal = true
	if not _wired:
		_wired = true
		# The simulation refusing the commission (a TECH_* error) frees the button.
		session.raw.connect(func(type: String, body: Dictionary) -> void:
			if type == "ERROR" and _pending != "" and String(body.get("code", "")).begins_with("TECH_"):
				_pending = ""
				host.refresh())


## Where the tree goes: on opening, to the item its card shows (it came back at its top left while the card showed
## one further right, fast playtest run 10); on a rebuild, to where the player left it.
func _place(scroll: ScrollContainer, tree: HudScreenManifestTree, shown: String) -> void:
	var nodes: Dictionary = tree.plan["nodes"]
	if _reveal and nodes.has(shown):
		var middle: Vector2 = tree.origin() + nodes[shown] + Vector2(HudScreenManifestTree.CARD_W, HudScreenManifestTree.CARD_H) * 0.5
		_scroll_at = (middle - scroll.size * 0.5).max(Vector2.ZERO)
	_reveal = false
	scroll.scroll_horizontal = int(_scroll_at.x)
	scroll.scroll_vertical = int(_scroll_at.y)


## Where the player leaves the tree, for the next rebuild.
func _keep_place(scroll: ScrollContainer) -> void:
	scroll.get_h_scroll_bar().value_changed.connect(func(value: float) -> void: _scroll_at.x = value)
	scroll.get_v_scroll_bar().value_changed.connect(func(value: float) -> void: _scroll_at.y = value)


func _techs() -> Array:
	return session.tech_catalog.filter(func(tech: Variant) -> bool: return tech is Dictionary)


func _owned() -> Array:
	return as_array(session.player.get("techIds"))


## The commission sent and not yet answered, or "" (pendingTechCommissionId).
func _pending_id() -> String:
	if _pending != "" and (_pending in _owned() or Time.get_ticks_msec() - _pending_at >= HudScreenManifestData.PENDING_TIMEOUT_MS):
		_pending = ""
	return _pending


func build(body: VBoxContainer) -> void:
	var techs := _techs()
	var column := HudKit.column(0)
	column.size_flags_vertical = Control.SIZE_EXPAND_FILL
	body.add_child(column)
	_scroll = ScrollContainer.new()
	_scroll.size_flags_vertical = Control.SIZE_EXPAND_FILL
	_scroll.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	HudKit.thin_scrollbar(_scroll.get_v_scroll_bar())
	HudKit.thin_scrollbar(_scroll.get_h_scroll_bar())
	column.add_child(_scroll)
	if techs.is_empty():
		var loading := HudKit.label("Loading Manifests…", HudKit.body_regular_font, 14, HudKit.MUTED)
		loading.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
		loading.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		var pad := MarginContainer.new()
		pad.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		for side: String in ["margin_left", "margin_top", "margin_right", "margin_bottom"]:
			pad.add_theme_constant_override(side, 18)
		pad.add_child(loading)
		_scroll.add_child(pad)
	else:
		var tree := HudScreenManifestTree.new()
		tree.show_tree(techs, _owned(), session.tech_choices, _closed, _selected)
		tree.picked.connect(func(id: String) -> void:
			_selected = id
			host.refresh())
		tree.lane_toggled.connect(func(branch: String) -> void:
			if branch in _closed:
				_closed.erase(branch)
			else:
				_closed.append(branch)
			host.refresh())
		_scroll.add_child(tree)
		var scroll := _scroll
		var shown := String(_shown(techs).get("id", ""))
		(func() -> void:
			if is_instance_valid(scroll):
				_place(scroll, tree, shown)
				_keep_place(scroll)).call_deferred()
	column.add_child(HudScreenManifestDetail.legend())
	var tech := _shown(techs)
	if tech.is_empty():
		return
	var gold := float(session.player.get("gold", 0))
	var net := float(session.player.get("incomePerMinute", 0)) - float(as_dict(session.player.get("upkeepPerMinute")).get("gold", 0))
	var tower := HudScreenManifestData.sweep_tower(session, _looking_at()) if game != null else -1
	var sweep := _sweep_from.bind(tower) if tower >= 0 else Callable()
	var detail := HudScreenManifestDetail.panel(session, techs, tech, _owned(), session.tech_choices, gold, net, _pending_id(), host.is_phone(), _commission, _go_to_town, HudScreenManifestPointer.town(session, game.orders.state if game != null else null), sweep)
	if not host.is_phone():
		column.add_child(detail)
		return
	# .v2m-detail on a phone: at most 42dvh, scrolling inside itself.
	var cap := floorf(host.get_viewport_rect().size.y * 0.42)
	if detail.get_combined_minimum_size().y <= cap:
		column.add_child(detail)
		return
	var well := ScrollContainer.new()
	well.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
	well.custom_minimum_size.y = cap
	HudKit.thin_scrollbar(well.get_v_scroll_bar())
	detail.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	well.add_child(detail)
	column.add_child(well)


## The picked Manifest, else the first one that can be commissioned.
func _shown(techs: Array) -> Dictionary:
	for tech: Dictionary in techs:
		if String(tech.get("id", "")) == _selected:
			return tech
	var open: Array = techs.filter(func(tech: Dictionary) -> bool: return HudScreenManifestData.state_of(tech, _owned(), session.tech_choices) == "available")
	for tech: Dictionary in open:
		if String(tech.get("id", "")) == FIRST_PICK:
			return tech
	return open[0] if not open.is_empty() else {}


func _commission(id: String) -> void:
	# Nothing asks before the Coin is spent, so the second tap of a double tap that opened the screen must not buy.
	if _pending_id() != "" or Time.get_ticks_msec() - _opened_at < OPENED_GRACE_MS:
		return
	_selected = id
	_pending = id
	_pending_at = Time.get_ticks_msec()
	session.command("CHOOSE_TECH", {"techId": id})
	host.refresh()


func _looking_at() -> Vector2:
	var at: Vector3 = game.host.rig.focus
	return Vector2(at.x, at.z)


## A commissioned Survey Sweep's button: the tower's tile with its Aether list open.
func _sweep_from(tower: int) -> void:
	_go_to_town(tower)
	game.host.hud._tile.open_side("aether")


## The Manufactory pointer: back to the map with that town selected.
func _go_to_town(index: int) -> void:
	host.close()
	game.fly_to(index)
	if game.host != null and game.host.has_method("_select_tile"):
		game.host.call("_select_tile", Vector2i(index % session.world.width, index / session.world.width))

