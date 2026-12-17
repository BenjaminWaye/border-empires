class_name HudScreenChronicle
extends HudScreenBase
## What has happened to us, newest first; a row with a place flies there.

const KIND_COLORS := {"combat": HudKit.ALERT, "alliance": Color(0.47, 0.67, 0.86), "tech": HudKit.GOLD}


func listens() -> Array:
	return ["notice"]


func interval() -> float:
	return 30.0


func note() -> String:
	return "%d entries" % session.chronicle.size() if not session.chronicle.is_empty() else ""


func build(body: VBoxContainer) -> void:
	if session.chronicle.is_empty():
		empty(body, "Nothing recorded yet")
		return
	var now := session.now_ms()
	for entry: Variant in session.chronicle:
		if not (entry is Dictionary):
			continue
		var index := int(entry.get("tile", -1))
		var kind := String(entry.get("kind", "info"))
		var panel := card(fly.bind(index) if index >= 0 else Callable())
		var line := HudKit.row(10)
		line.mouse_filter = Control.MOUSE_FILTER_IGNORE
		line.add_child(HudKit.swatch(KIND_COLORS.get(kind, HudKit.MUTED), 8))
		line.add_child(wrapped(String(entry.get("text", "")), HudKit.TEXT, 14))
		if index >= 0 and game != null:
			line.add_child(figure("(%d,%d)" % [index % game.world.width, index / game.world.width], HudKit.MUTED, 10))
		line.add_child(figure(ago(now - float(entry.get("at", now))), HudKit.MUTED, 10, 52.0))
		panel.add_child(line)
		body.add_child(panel)
