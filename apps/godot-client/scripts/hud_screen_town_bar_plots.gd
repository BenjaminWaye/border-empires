class_name HudScreenTownBarPlots
extends RefCounted
## The Town bar's "Garrison plots" (client-town-plot-garrison.ts,
## client-hud-v2-town-garrison-plots.ts): your FRONTIER land around a
## garrisoned town past Settlement that a Garrison could start on now (the
## same test as Garrison Many: visible, not going or queued, inside reach),
## all queued in one press. Short on manpower still queues; short on coin is
## refused.


## The plots, re-read on every render and press.
static func plots(screen: HudScreenTown) -> Array:
	var session := screen.session
	var state := BuildCatalogState.new(session)
	var town := state.tile(screen.town)
	var tier := state.tier_of(town)
	if tier in ["", "SETTLEMENT"] or String(town.get("ownerId", "")) != session.self_id or String(town.get("ownershipState", "")) != "SETTLED" or screen.game == null:
		return []
	var many: OrdersSelectMany = screen.game.orders.select.many
	var out: Array = []
	for entry: Array in state.ring(screen.town, BuildCatalogState.ring_radius(tier)):
		var tile := state.tile(entry[0])
		if not tile.has("town") and not bool(tile.get("optimisticPending", false)) and many.reason(entry[0]) == "":
			out.append(entry[0])
	return out


static func _settle_cost() -> int:
	return int(BuildCatalogState.data().get("constants", {}).get("settleCost", 0))


## "3 plots · 60 manpower" (with the coin first when a Garrison costs coin).
static func cost(session: LiveSession, count: int) -> String:
	var coin := count * _settle_cost()
	return "%d plot%s · %s%d manpower" % [count, "" if count == 1 else "s", "%d coin, " % coin if coin > 0 else "", count * int(session.player.get("settleManpowerCost", 20))]


static func reason(session: LiveSession) -> String:
	return "" if float(session.player.get("gold", 0)) >= _settle_cost() else "Need %d coin" % _settle_cost()


static func garrison(screen: HudScreenTown, _shown: Array) -> void:
	var session := screen.session
	var list := plots(screen)
	var queued := 0
	for index: int in list:
		var x := index % session.world.width
		var y := index / session.world.width
		if BuildCatalogPlan.enqueue(session, {"x": x, "y": y, "tileKey": "%d,%d" % [x, y], "kind": "SETTLE"}) != "":
			queued += 1
	var missed := list.size() - queued
	screen.game.host.hud.toast("Garrisoning %d plot%s%s." % [queued, "" if queued == 1 else "s", "; %d could not be queued" % missed if missed > 0 else ""] if queued > 0 else "No plots could be garrisoned.")
	screen.host.refresh()
