class_name HudPanelIntegrity
extends HudPanelDock
## P2 Empire Integrity (client-defensibility-html.ts
## renderDefensibilityPanelHtml, client-hud-weak-defensibility-toggle.ts):
## the score and its income effect, Show weak tiles with the weak tiles and
## holes listed, what an open side is, the land/side counts, where the %
## comes from, tips, and the income and growth effect. Opened by the
## Integrity chip. Integrity, owned/garrisoned tiles and open sides are the
## server's (PLAYER_UPDATE integrityPct, T, Ts, Es); side counts, weak tiles
## and holes are counted from the tiles this client holds, as the web does.

const ECON_MIN := 0.85
const ECON_MAX := 1.15
const GROWTH_MIN := 0.9
const GROWTH_MAX := 1.1
const MIN_GARRISON := 0.1
const UNGARRISONED_PENALTY := 0.3
const FULL_SCORE_RATIO := 0.8
const WEAK_LIST_LIMIT := 8
const STAT_TEXT := Color(0.745, 0.824, 0.918, 0.72)
const STAT_VALUE := Color("f5f9ff")
const TIP_TEXT := Color(0.894, 0.933, 0.973, 0.84)
const WARN_EDGE := Color("ffb35c")
const CRIT_EDGE := Color("ff6b6b")

## state.showWeakDefensibility: survives redraws and reopening.
var show_weak := false


func title() -> String:
	return "Empire Integrity"


func hint() -> String:
	return "Compact garrisoned land · more coin and growth"


func listens() -> Array:
	return ["player", "tiles"]


static func ideal_exposure(tiles: int) -> float:
	return 2.0 * ceil(2.0 * sqrt(maxf(1.0, tiles)))


## packages/shared math.ts defensibilityScore.
static func shape_score(tiles: int, open: float) -> float:
	if open <= 0.0:
		return 1.0
	var ratio := clampf(ideal_exposure(tiles) / open, 0.0, 1.0)
	if ratio >= FULL_SCORE_RATIO:
		return 1.0
	return clampf(ratio / (0.2 + 0.8 * ratio), 0.0, 1.0)


static func _sign(value: int) -> String:
	return "+%d%%" % value if value >= 0 else "%d%%" % value


static func _fmt(value: float) -> String:
	return str(int(value)) if fmod(value, 1.0) == 0.0 else "%.1f" % value


## The session's drop notice (hud_figures.gd), redrawn when a new one is raised.
func _drop() -> HudIntegrityDrop:
	var bar := hud()
	return bar._figures.integrity_drop if bar != null else null


func opened() -> void:
	super()
	var drop := _drop()
	if drop != null and not drop.changed.is_connected(host.refresh):
		drop.changed.connect(host.refresh)


func build_panel(column: VBoxContainer) -> void:
	var player := session.player
	var shape := HudPanelIntegrityShape.new(session)
	var tiles := shape.own_tiles()
	var parts := shape.breakdown(tiles)
	var pct := float(player.get("integrityPct", 100.0))
	var owned := int(player.get("T", tiles.size()))
	# Until the first full PLAYER_UPDATE the web keeps its defaults (settledT 1, settledE 4).
	var garrisoned := maxi(0, int(player.get("Ts", 1)))
	var open := maxf(0.0, float(player.get("Es", 4)))
	var share := clampf(float(garrisoned) / owned, 0.0, 1.0) if owned > 0 else 0.0
	var shortfall := maxf(0.0, MIN_GARRISON - share) / MIN_GARRISON
	var shape_pct := roundi(shape_score(maxi(1, owned), open) * 100.0)
	var garrison_pct := roundi(share * 100.0)
	var penalty_pct := roundi((UNGARRISONED_PENALTY * shortfall if owned > 0 else 0.0) * 100.0)
	var t := clampf(pct / 100.0, 0.0, 1.0)
	var econ_pct := roundi((lerpf(ECON_MIN, ECON_MAX, t) - 1.0) * 100.0)
	var weak := shape.weak_entries(tiles)
	var drop := _drop()
	if drop != null:
		HudPanelIntegrityDrop.build(self, column, drop.notice)
	_hero(column, roundi(pct), econ_pct, shape_pct, garrison_pct, penalty_pct, weak, shape, tiles)
	var what := card_box()
	what.add_child(strong("What is an \"open side\"?", PARCHMENT_100))
	what.add_child(rich("All your land counts, garrisoned or not. A side is [i]open[/i] when it faces land that isn't yours: empty, enemy or barbarian land is where enemies walk in. Water and mountains block them, so those sides are [i]not[/i] open. [b]Fewer open sides = harder to invade = higher score.[/b]"))
	add_card(column, what)
	var counts := card_box()
	counts.add_child(_grid([["Your land", str(owned), STAT_VALUE], ["Garrisoned", "%d · %d%%" % [garrisoned, garrison_pct], STAT_VALUE], ["Open sides", str(parts["exposed"]), STAT_VALUE], ["Walls (water + mountain)", str(parts["shield"]), STAT_VALUE], ["Tile-to-tile borders", str(roundi(parts["internal"] / 2.0)), STAT_VALUE]]))
	add_card(column, counts)
	var source := card_box()
	source.add_child(strong("Where does the % come from?", PARCHMENT_100))
	source.add_child(text("Your shape: your open sides against the fewest any empire your size could have (a perfect blob). With under %d%% of your land garrisoned, you lose up to %d%%." % [roundi(MIN_GARRISON * 100.0), roundi(UNGARRISONED_PENALTY * 100.0)]))
	var ideal := ideal_exposure(owned) if owned > 0 else 0.0
	var cutoff := ideal / FULL_SCORE_RATIO if owned > 0 else 0.0
	source.add_child(_line("Shape", "%d%%" % shape_pct, PARCHMENT_100))
	source.add_child(_line("Too little garrisoned", "−%d%%" % penalty_pct if penalty_pct > 0 else "none", NEGATIVE if penalty_pct > 0 else POSITIVE))
	source.add_child(_line("A perfect blob your size would have", _fmt(ideal), PARCHMENT_100))
	source.add_child(_line("You score 100% if you stay at or below", _fmt(cutoff), PARCHMENT_100))
	source.add_child(_line("You actually have", _fmt(open), POSITIVE if open <= cutoff else NEGATIVE))
	add_card(column, source)
	var better := card_box()
	better.add_child(strong("How to make it better", PARCHMENT_100))
	for tip: String in parts["tips"]:
		better.add_child(shaded_line(text(tip, TIP_TEXT, 13), Control.new()))
	add_card(column, better)
	_effect(column, t)


func _hero(column: VBoxContainer, rounded: int, econ_pct: int, shape_pct: int, garrison_pct: int, penalty_pct: int, weak: Array, shape: HudPanelIntegrityShape, tiles: Array) -> void:
	var hero := card_box()
	var head := HudKit.row(10)
	var left := HudKit.column(2)
	left.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	var kicker := HudKit.label("EMPIRE INTEGRITY", HudKit.body_regular_font, 11, PARCHMENT_MUTED)
	HudKit.track(kicker, 0.88)
	left.add_child(kicker)
	left.add_child(strong("%d%%" % rounded, PARCHMENT_100, 30))
	head.add_child(left)
	head.add_child(_pill(econ_pct))
	hero.add_child(head)
	var copy := "Great shape: no more open sides than the most compact empire your size." if shape_pct >= 100 else "Too many sides of your land face open ground. Grow into one fat blob, not long thin lines."
	if penalty_pct > 0:
		copy += " Only %d%% of your land is garrisoned: −%d%% until you garrison %d%%." % [garrison_pct, penalty_pct, roundi(MIN_GARRISON * 100.0)]
	copy += " You're earning the full income and growth bonus." if rounded >= 100 else " Your income and growth bonus scales with this score."
	hero.add_child(text(copy))
	var label := ("Hide weak tiles" if show_weak else "Show weak tiles") + (" (%d)" % weak.size() if weak.size() > 0 else "")
	var toggle := panel_button(label, _toggle.bind(shape, tiles), host.is_phone(), 13)
	toggle.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	hero.add_child(toggle)
	if show_weak:
		var list := HudKit.column(6)
		for entry: Dictionary in weak.slice(0, WEAK_LIST_LIMIT):
			list.add_child(_weak_row("(%d, %d)" % [entry["x"], entry["y"]], entry["reason"], entry["critical"], Vector2i(entry["x"], entry["y"])))
		if not weak.is_empty():
			hero.add_child(list)
		if weak.size() > WEAK_LIST_LIMIT:
			hero.add_child(text("+%d more highlighted on the map." % (weak.size() - WEAK_LIST_LIMIT)))
		var holes := shape.holes(tiles)
		if not holes.is_empty():
			var hole_list := HudKit.column(6)
			for hole: Vector2i in holes.slice(0, WEAK_LIST_LIMIT):
				hole_list.add_child(_weak_row("Take (%d, %d)" % [hole.x, hole.y], "Hole", true, hole, true))
			hero.add_child(hole_list)
	add_card(column, hero)


## .defense-rating-strong / -fragile: "+15% income".
func _pill(econ_pct: int) -> Control:
	var good := econ_pct >= 0
	var pill := PanelContainer.new()
	var face := HudKit.box(Color(0.071, 0.384, 0.251, 0.24) if good else Color(0.463, 0.31, 0.082, 0.24), Color(0.27, 0.839, 0.553, 0.34) if good else Color(1, 0.82, 0.4, 0.4), 0, 999)
	face.content_margin_left = 10
	face.content_margin_right = 10
	face.content_margin_top = 5
	face.content_margin_bottom = 5
	pill.add_theme_stylebox_override("panel", face)
	pill.size_flags_vertical = Control.SIZE_SHRINK_BEGIN
	pill.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var words := HudKit.label(("+%d%% income" % econ_pct if good else "%d%% income" % econ_pct).to_upper(), bold, 11, Color("97f0bd") if good else Color("ffe08b"))
	HudKit.track(words, 0.66)
	pill.add_child(words)
	return pill


## .defense-weak-tile: a go-to button and why, edged amber (2 sides) or red (3+).
func _weak_row(button_text: String, why: String, critical: bool, at: Vector2i, take := false) -> Control:
	var panel := PanelContainer.new()
	var face := HudKit.box(SHADE, CRIT_EDGE if critical else WARN_EDGE, 0, 10)
	face.set_border_width_all(0)
	face.border_width_left = 3
	face.content_margin_left = 8
	face.content_margin_right = 8
	face.content_margin_top = 6
	face.content_margin_bottom = 6
	panel.add_theme_stylebox_override("panel", face)
	panel.mouse_filter = Control.MOUSE_FILTER_PASS
	var row := HudKit.row(8)
	row.add_child(panel_button(button_text, _go.bind(at, take), host.is_phone()))
	var words := text(why, TIP_TEXT, 12)
	words.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	row.add_child(words)
	panel.add_child(row)
	return panel


## .defense-stat-grid: two columns (one below 720px wide, style.css).
func _grid(stats: Array) -> GridContainer:
	var grid := GridContainer.new()
	grid.columns = 1 if host.get_viewport_rect().size.x <= 720.0 else 2
	grid.add_theme_constant_override("h_separation", 8)
	grid.add_theme_constant_override("v_separation", 8)
	grid.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	for stat: Array in stats:
		var cell := PanelContainer.new()
		var face := HudKit.box(SHADE, Color.TRANSPARENT, 0, 10)
		face.set_border_width_all(0)
		face.content_margin_left = 10
		face.content_margin_right = 10
		face.content_margin_top = 9
		face.content_margin_bottom = 9
		cell.add_theme_stylebox_override("panel", face)
		cell.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		cell.mouse_filter = Control.MOUSE_FILTER_PASS
		var inner := HudKit.column(4)
		inner.add_child(text(stat[0], STAT_TEXT, 11))
		inner.add_child(strong(stat[1], stat[2], 18))
		cell.add_child(inner)
		grid.add_child(cell)
	return grid


func _line(label: String, value: String, tone: Color) -> Control:
	return shaded_line(text(label, LINE_TEXT, 13), strong(value, tone))


## "Income & growth effect": the multipliers now and at both ends.
func _effect(column: VBoxContainer, t: float) -> void:
	var econ := roundi((lerpf(ECON_MIN, ECON_MAX, t) - 1.0) * 100.0)
	var growth := roundi((lerpf(GROWTH_MIN, GROWTH_MAX, t) - 1.0) * 100.0)
	var inner := card_box()
	inner.add_child(strong("Income & growth effect", PARCHMENT_100))
	inner.add_child(text("Compact empires earn a bonus; sprawling empires take a penalty. At 100%% that's %s income and %s growth — at 0%% it flips to %s and %s." % [_sign(roundi((ECON_MAX - 1.0) * 100.0)), _sign(roundi((GROWTH_MAX - 1.0) * 100.0)), _sign(roundi((ECON_MIN - 1.0) * 100.0)), _sign(roundi((GROWTH_MIN - 1.0) * 100.0))]))
	var coin := 0.0
	for row: Dictionary in HudPanelEconomyData.coin(session.player)["earned"]:
		if row["label"] == HudPanelEconomyData.INTEGRITY_LABEL:
			coin = row["amount"]
	var income := _sign(econ) + (" · %s" % coin_per_day(coin) if coin != 0.0 else "")
	inner.add_child(_grid([["Income effect", income, POSITIVE if econ >= 0 else NEGATIVE], ["Growth effect", _sign(growth), POSITIVE if growth >= 0 else NEGATIVE]]))
	add_card(column, inner)


## toggleWeakDefensibility: turning it on pans to the weakest tile and says why.
func _toggle(shape: HudPanelIntegrityShape, tiles: Array) -> void:
	show_weak = not show_weak
	var bar := hud()
	HudLens.set_weak(bar, show_weak)  # the highlight on the map (weak_overlay.gd)
	if not show_weak:
		if bar != null:
			bar.toast("Weak tiles hidden.", "", "info")
	else:
		var from: Variant = null
		if game != null and game.host != null and game.host.get("rig") != null:
			from = Vector2(game.host.rig.focus.x, game.host.rig.focus.z)
		var entries := shape.weak_entries(tiles, from)
		if entries.is_empty():
			if bar != null:
				bar.toast("No weak tiles: none of your land has more than 1 open side.", "", "info")
		else:
			var first: Dictionary = entries[0]
			look_at_tile(first["x"], first["y"])
			if bar != null:
				bar.toast("Showing %d weak tile%s. Weakest at (%d, %d): %s." % [entries.size(), "" if entries.size() == 1 else "s", first["x"], first["y"], first["reason"]], "", "info")
			if host.is_phone():
				host.close()
				return
	host.refresh()


## A hole's "Take" opens its tile menu (Expand is one tap away); the rest only show the tile.
func _go(at: Vector2i, take := false) -> void:
	if take:
		focus_tile(at.x, at.y)
	else:
		look_at_tile(at.x, at.y)
	if host.is_phone():
		host.close()
