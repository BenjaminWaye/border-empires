class_name HudPanelManpower
extends HudPanelDock
## P3 Manpower (client-side-panel-html.ts renderManpowerPanelHtml,
## client-manpower-panel-info.ts, client-muster-flags-panel.ts,
## client-muster-drain.ts): the pool against its cap, what a batch pays and
## when, "How manpower works", the cap and regen modifiers and the player's
## muster flags. Opened by the manpower orb.

const WINDOW_MS := 4 * 60 * 60 * 1000
const WINDOW_MINUTES := 240.0
const DRAW_WINDOW_MS := 10 * 60 * 1000
const MUSTER_ATTACK_COST := 60.0
const FRONTIER_ATTACK_MUSTER_COST := 15.0
const INFO := "Manpower pays for every claim, garrison, build and attack. Regeneration is paid out as one batch every 4 hours%s rather than ticking up. Fed towns raise cap and regeneration. Recently captured towns contribute less until they stabilize. Your landing reserve and Waystation grants can take you over the cap; no batch is paid until you spend below it. New capacity, such as a town you take, is added to your manpower at once, even over the cap."

## The explainer's open state survives redraws (manpowerInfoOpen).
var info_open := false
## client-muster-draw-log.ts: tile key -> {last, updated, gains: [[at, amount]]}.
var draw_log := {}
var _batch_at := -1.0
var _batch_amount := -1.0
var _wired := false


func title() -> String:
	return "Manpower"


func hint() -> String:
	return "Expand, garrison, build, attack · refills every 4h"


func listens() -> Array:
	return ["player", "tiles"]


## The web re-renders every second while the panel is open with a flag out
## (client-muster-status-ticker.ts); the batch countdown is in minutes.
func interval() -> float:
	return 1.0 if not _own_flags().is_empty() else 15.0


## The guide's "Tap your manpower gauge" step is done once this has opened (social_guide.gd).
static var ever_opened := false


func opened() -> void:
	super.opened()
	ever_opened = true
	if not _wired:
		_wired = true
		session.player_changed.connect(_stamp_batch)
	_stamp_batch()


## state.nextManpowerBatchAmountAt: when the server's next-batch figure arrived.
func _stamp_batch() -> void:
	var amount: Variant = session.player.get("nextManpowerBatchAmount")
	if (amount is float or amount is int) and float(amount) != _batch_amount:
		_batch_amount = float(amount)
		_batch_at = session.now_ms()


# ---- Refill schedule (packages/shared/src/manpower-refill.ts) ----

## FNV-1a of the player id, as the server hashes it.
static func refill_offset_ms(player_id: String) -> int:
	var hash := 0x811c9dc5
	for i in player_id.length():
		hash = hash ^ player_id.unicode_at(i)
		hash = (hash * 0x01000193) & 0xFFFFFFFF
	return hash % WINDOW_MS


static func last_refill_ms(player_id: String, now: float) -> float:
	var offset := refill_offset_ms(player_id)
	return floorf((now - offset) / WINDOW_MS) * WINDOW_MS + offset


static func next_refill_ms(player_id: String, now: float) -> float:
	return last_refill_ms(player_id, now) + WINDOW_MS


## formatHoursMinutes: "0h 19m", "<1m" once due.
static func hours_minutes(ms: float) -> String:
	var minutes := int(ceil(maxf(0.0, ms) / 60000.0))
	if minutes < 1:
		return "<1m"
	return "%dh %dm" % [minutes / 60, minutes % 60]


func _next_batch_amount(now: float) -> Variant:
	if _batch_at < 0.0 or session.self_id == "":
		return null
	return null if _batch_at < last_refill_ms(session.self_id, now) else _batch_amount


# ---- Panel ----

func build_panel(column: VBoxContainer) -> void:
	var player := session.player
	var now := session.now_ms()
	var manpower := float(player.get("manpower", 0))
	var cap := float(player.get("manpowerCap", 0))
	var regen := float(player.get("manpowerRegenPerMinute", 0))
	var next_at: Variant = next_refill_ms(session.self_id, now) if session.self_id != "" else null
	var summary := card_box(0)
	var head := HudKit.row(10)
	var left := HudKit.column(0)
	left.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	left.add_child(_kicker("Manpower"))
	left.add_child(strong("%d/%d" % [roundi(manpower), roundi(cap)], PARCHMENT_100))
	head.add_child(left)
	var rate := HudKit.label("+%d per batch" % roundi(maxf(0.0, regen) * WINDOW_MINUTES), HudKit.body_regular_font, 13, VERDIGRIS_300 if regen > 0.001 else (EMBER_400 if regen < -0.001 else PARCHMENT_MUTED))
	rate.size_flags_vertical = Control.SIZE_SHRINK_END
	head.add_child(rate)
	summary.add_child(head)
	var callout := _callout(manpower, cap, regen, _next_batch_amount(now), next_at, now)
	if callout != null:
		summary.add_child(callout)
	if next_at != null and manpower < cap and regen > 0.0:
		summary.add_child(_spaced(_footnote(_full_text(manpower, cap, regen, float(next_at), now, _next_batch_amount(now))), 6))
	summary.add_child(_spaced(_info(next_at, now), 8))
	summary.add_child(_spaced(_done_button(), 10))
	_add_spaced_card(column, summary)
	var breakdown := as_dict(player.get("manpowerBreakdown"))
	_modifiers(column, "Cap modifiers", as_array(breakdown.get("cap")), 1.0)
	_modifiers(column, "Regen modifiers (per batch)", as_array(breakdown.get("regen")), WINDOW_MINUTES)
	_flags(column, manpower, cap, now)


## .manpower-summary-card / .manpower-detail-card carry margin-top 12px on top of the 12px gap.
func _add_spaced_card(column: VBoxContainer, inner: VBoxContainer) -> void:
	var wrap := MarginContainer.new()
	wrap.add_theme_constant_override("margin_top", 12)
	wrap.add_child(inner.get_meta("card"))
	column.add_child(wrap)


func _spaced(node: Control, top: int) -> Control:
	var wrap := MarginContainer.new()
	wrap.add_theme_constant_override("margin_top", top)
	wrap.add_child(node)
	return wrap


## .economy-detail-kicker / .manpower-detail-card h4.
func _kicker(value: String, size := 11) -> Label:
	var label := HudKit.label(value, HudKit.title_font, size, BRASS_300)
	HudKit.track(label, 0.88)
	label.mouse_filter = Control.MOUSE_FILTER_IGNORE
	return label


## Leaves early: the sheet the orb's own "I'm done" opens.
func _done_button() -> Control:
	var button := HudScreenTownKit.label_button("I'm done", HudKit.title_font, 14, HudKit.GOLD_HI, Color.TRANSPARENT, HudKit.GOLD, HudKit.GOLD_HI)
	button.custom_minimum_size.y = 44
	button.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	button.pressed.connect(func() -> void:
		if game != null:
			(game.host.hud.get_node("HudDone") as HudDone).open_sheet())
	return button


func _footnote(value: String) -> Label:
	return text(value, PARCHMENT_MUTED, 11)


## manpowerNextBatchHtml: the big "+N in 0h 19m" / Bonus / Full / Paused callout.
func _callout(manpower: float, cap: float, regen: float, amount: Variant, next_at: Variant, now: float) -> Control:
	if manpower > cap:
		return _callout_box("Bonus · refill resumes below %s" % num(floorf(cap)), "+%s" % num(floorf(manpower - cap)), VERDIGRIS_300)
	if manpower >= cap:
		var state := "Manpower" if next_at == null else "Manpower · batch in %s adds nothing" % hours_minutes(float(next_at) - now)
		return _callout_box(state, "Full", VERDIGRIS_300)
	if not (regen > 0.0) and not (amount != null and float(amount) > 0.0):
		return _callout_box("Regeneration", "Paused", EMBER_400)
	if next_at == null:
		return null
	var label := "Next batch in" if amount == null else "+%d in" % roundi(maxf(0.0, minf(cap - manpower, float(amount))))
	return _callout_box(label, hours_minutes(float(next_at) - now), BRASS_100)


func _callout_box(label: String, value: String, tone: Color) -> Control:
	var panel := PanelContainer.new()
	var face := HudKit.box(Color(0.078, 0.063, 0.039, 0.55), BRASS_700, 0, 8)
	face.content_margin_left = 12
	face.content_margin_right = 12
	face.content_margin_top = 10
	face.content_margin_bottom = 10
	panel.add_theme_stylebox_override("panel", face)
	panel.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var row := HudKit.row(12)
	var words := text(label.to_upper(), PARCHMENT_MUTED, 12)
	HudKit.track(words, 0.96)
	words.size_flags_vertical = Control.SIZE_SHRINK_END
	row.add_child(words)
	var figure_label := HudKit.label(value, HudKit.body_font, 24, tone)
	figure_label.size_flags_vertical = Control.SIZE_SHRINK_END
	row.add_child(figure_label)
	panel.add_child(row)
	return _spaced(panel, 10)


## manpowerFullStatusText.
static func _full_text(manpower: float, cap: float, regen: float, next_at: float, now: float, batch: Variant = null) -> String:
	var per_refill := regen * WINDOW_MINUTES
	# The next batch at the server's figure (less when manpower was spent after sitting at the cap), as the Chronicle counts it.
	var first := float(batch) if batch != null else per_refill
	var ms := maxf(0.0, next_at - now) + maxf(0.0, ceilf((cap - manpower - first) / per_refill)) * WINDOW_MS
	return "Manpower full in %s." % hours_minutes(ms)


## <details> "? How manpower works".
func _info(next_at: Variant, now: float) -> Control:
	var box := HudKit.column(6)
	var toggle := HudKit.row(6)
	toggle.mouse_filter = Control.MOUSE_FILTER_STOP
	toggle.mouse_default_cursor_shape = Control.CURSOR_POINTING_HAND
	var ring := PanelContainer.new()
	var circle := HudKit.box(BRASS_700 if info_open else Color.TRANSPARENT, BRASS_500, 0, 9)
	ring.add_theme_stylebox_override("panel", circle)
	ring.custom_minimum_size = Vector2(18, 18)
	ring.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var mark := HudKit.label("?", bold, 11, Color.WHITE if info_open else BRASS_300)
	mark.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	mark.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	ring.add_child(mark)
	toggle.add_child(ring)
	var words := HudKit.label("How manpower works", HudKit.body_regular_font, 12, PARCHMENT_MUTED)
	words.mouse_filter = Control.MOUSE_FILTER_IGNORE
	toggle.add_child(words)
	toggle.gui_input.connect(func(event: InputEvent) -> void:
		if event is InputEventMouseButton and event.pressed and event.button_index == MOUSE_BUTTON_LEFT:
			info_open = not info_open
			host.refresh())
	var holder := HudKit.row(0)
	holder.add_child(toggle)
	box.add_child(holder)
	if info_open:
		var when := "" if next_at == null else " (your next: in %s)" % hours_minutes(float(next_at) - now)
		var body := PanelContainer.new()
		var edge := HudKit.box(Color.TRANSPARENT, BRASS_700, 0)
		edge.set_border_width_all(0)
		edge.border_width_left = 2
		edge.content_margin_left = 8
		edge.content_margin_right = 8
		edge.content_margin_top = 6
		edge.content_margin_bottom = 6
		body.add_theme_stylebox_override("panel", edge)
		body.add_child(_footnote(INFO % when))
		box.add_child(body)
	return box


func _modifiers(column: VBoxContainer, heading: String, lines: Array, scale: float) -> void:
	var inner := card_box(8)
	inner.add_child(_kicker(heading, 13))
	for line: Variant in lines:
		if not (line is Dictionary):
			continue
		var amount := float(line.get("amount", 0)) * scale
		# toFixed(amount % 1 === 0 ? 0 : 1); float noise (0.2083 × 240) still reads whole.
		var whole := absf(amount - roundf(amount)) < 1e-6
		var shown := ("+" if amount >= 0.0 else "") + (str(int(roundf(amount))) if whole else "%.1f" % amount)
		var left := HudKit.column(2)
		left.add_child(text(String(line.get("label", "")), LINE_TEXT, 13))
		if String(line.get("note", "")) != "":
			left.add_child(text(String(line["note"]), PARCHMENT_MUTED, 11))
		inner.add_child(shaded_line(left, strong(shown)))
	_add_spaced_card(column, inner)


func _own_flags() -> Array:
	var orders := game.orders.state if game != null and game.orders != null else null
	return orders.own_flags() if orders != null else []


## "Active muster flags": one row per flag; a tap pans to it.
func _flags(column: VBoxContainer, manpower: float, cap: float, now: float) -> void:
	var inner := card_box(8)
	inner.add_child(_kicker("Active muster flags", 13))
	var orders: OrdersState = game.orders.state if game != null and game.orders != null else null
	var rows: Array = []
	var seen := {}
	for index: int in _own_flags():
		var muster: Dictionary = orders.flags[index]
		var x := index % session.world.width
		var y := index / session.world.width
		var key := "%d,%d" % [x, y]
		seen[key] = true
		var flag_cap := float(orders.flag_cap(int(muster.get("capLevel", 0))))
		var amount := float(muster.get("amount", 0))
		_observe(key, muster, now)
		var per_min := float(muster.get("ratePerMin", 0))
		rows.append({"x": x, "y": y, "amount": amount, "cap": flag_cap, "strike": _strike(muster, now), "status": orders.flag_status(index, true),
			"drawn": _drawn(key, now), "refill": per_min if per_min > 0.0 and amount < flag_cap - 0.5 and manpower > 0.0 else 0.0})
	for key: String in draw_log.keys():
		if not seen.has(key):
			draw_log.erase(key)
	var drain := 0.0
	for row: Dictionary in rows:
		drain += maxf(0.0, row["refill"])
	if drain >= 0.5:
		inner.add_child(_footnote("Refilling from your pool: −%s/min · clear a flag to stop it" % num(drain)))
	if rows.is_empty():
		inner.add_child(_footnote("No active muster flags."))
	for row: Dictionary in rows:
		var left := HudKit.column(2)
		left.add_child(text("(%d, %d)" % [row["x"], row["y"]], PARCHMENT_100, 13))
		left.add_child(text(row["status"], PARCHMENT_MUTED, 11))
		left.add_child(text(_draw_text(row), PARCHMENT_MUTED, 11))
		var fill := "%d / %d" % [int(floorf(row["amount"])), int(floorf(row["cap"]))]
		if row["strike"] != null:
			fill = "%d / %d to strike" % [int(floorf(row["amount"])), int(floorf(float(row["strike"])))]
		var at := Vector2i(row["x"], row["y"])
		inner.add_child(shaded_line(left, strong(fill), func() -> void: focus_tile(at.x, at.y)))
	_add_spaced_card(column, inner)


## marchFlagCommitment: a MARCH flag's strike figure.
func _strike(muster: Dictionary, now: float) -> Variant:
	var commit := float(muster.get("commitManpower", 0))
	if String(muster.get("mode", "")) != "MARCH" or commit <= 0.0:
		return null
	if not muster.has("targetX") or not muster.has("targetY"):
		return commit
	var target := session.tile(session.world.index_of(posmod(int(muster["targetX"]), session.world.width), posmod(int(muster["targetY"]), session.world.height)))
	var state := String(target.get("ownershipState", ""))
	var hold := state == "FRONTIER" and float(target.get("captureHoldUntil", 0)) > now
	if state == "SETTLED":
		return commit
	if not hold:
		return null
	return maxf(FRONTIER_ATTACK_MUSTER_COST, roundf(commit * FRONTIER_ATTACK_MUSTER_COST / MUSTER_ATTACK_COST))


## musterFlagDrawText: "Drew 120 in 10m · −45/min · fills to 150".
func _draw_text(row: Dictionary) -> String:
	var parts := PackedStringArray(["Drew %s in 10m" % num(row["drawn"])])
	if row["refill"] >= 0.5:
		parts.append("−%s/min" % num(row["refill"]))
	parts.append("full" if row["amount"] >= row["cap"] - 0.5 else "fills to %s" % num(row["cap"]))
	return " · ".join(parts)


## observeMusterSample: a newer server sample holding more counts as drawn.
func _observe(key: String, muster: Dictionary, now: float) -> void:
	var amount := float(muster.get("amount", 0))
	var updated := float(muster.get("updatedAt", 0))
	if not draw_log.has(key):
		draw_log[key] = {"last": amount, "updated": updated, "gains": []}
		return
	var draws: Dictionary = draw_log[key]
	if updated == float(draws["updated"]):
		return
	var gain := amount - float(draws["last"])
	draws["last"] = amount
	draws["updated"] = updated
	if gain > 0.0:
		draws["gains"].append([now, gain])


func _drawn(key: String, now: float) -> float:
	if not draw_log.has(key):
		return 0.0
	var gains: Array = draw_log[key]["gains"]
	while not gains.is_empty() and (now - float(gains[0][0]) > DRAW_WINDOW_MS or gains.size() > 240):
		gains.pop_front()
	var total := 0.0
	for gain: Array in gains:
		total += float(gain[1])
	return total
