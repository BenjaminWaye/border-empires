class_name HudFigures
extends RefCounted
## Figures the HUD derives from the player as the web does: the Food chip's
## free slots (client-hud-v2-resource-bar.ts) and the orb's refill line inputs
## (orbInputForState in client-hud-v2-orb.ts).

## state.nextManpowerBatchAmount and when it arrived (nextManpowerBatchAmountAt).
var _batch: Variant = null
var _batch_at := -1.0
var _listening := false
## The Chronicle bubble's count, kept for the whole session.
var chronicle := HudChronicleBadge.new()
## The Ranks bubble's "#36 → #33", kept for the whole session.
var rank := HudRankNotice.new()
## The Integrity "Why it fell" notice, kept for the whole session.
var integrity_drop := HudIntegrityDrop.new()


## Food chip: free FOOD slots (supply less demand), "−n short" when over.
func food(session: LiveSession, chip: HudChip) -> void:
	var slots: Variant = session.player.get("resourceSlots")
	if not (slots is Dictionary):
		return
	var total := maxi(0, int(slots.get("supply", {}).get("FOOD", 0)))
	var used := maxi(0, int(slots.get("demand", {}).get("FOOD", 0)))
	var free := total - used
	var tint := HudKit.AMBER if free < 0 else (HudKit.GREEN_HI if free > 0 else HudKit.MUTED)
	chip.show_value(("−" if free < 0 else "") + grouped(absi(free)), tint, " short" if free < 0 else " free")
	chip.tooltip_text = "Food: %s%s (%d / %d used)" % [grouped(absi(free)), " slots short" if free < 0 else " free slots", used, total]


## The orb's next refill and next batch; the batch figure is dropped once the
## refill it described has passed (freshNextBatchAmount).
func refill(session: LiveSession, orb: ManpowerOrb) -> void:
	var now := session.now_ms()
	integrity_drop.start(session)
	if not _listening:
		_listening = true
		if session.player.has("nextManpowerBatchAmount"):
			_batch = session.player["nextManpowerBatchAmount"]
			_batch_at = now
		session.raw.connect(func(_type: String, body: Dictionary) -> void:
			var source: Variant = body.get("player") if body.get("player") is Dictionary else body
			if source.has("nextManpowerBatchAmount"):
				_batch = source["nextManpowerBatchAmount"]
				_batch_at = session.now_ms())
	if session.self_id == "":
		return
	var fresh: Variant = _batch if _batch != null and _batch_at >= HudPanelManpower.last_refill_ms(session.self_id, now) else null
	orb.set_refill(HudPanelManpower.next_refill_ms(session.self_id, now), now, fresh, float(session.player.get("manpowerRegenPerMinute", 0.0)))


static func grouped(value: int) -> String:
	var text := str(absi(value))
	var out := ""
	while text.length() > 3:
		out = "," + text.right(3) + out
		text = text.left(text.length() - 3)
	return ("-" if value < 0 else "") + text + out
