class_name FlagMenuTest
extends RefCounted
## Selecting your own flag opens its menu, as on the web
## (client-hud-v2-tile-dock.ts; report 2026-12-25: it started closed).


## The bar's rows for a flag tile, through the real fold and roles.
class Rows extends TileActions:
	var menu: OrdersFlagMenu
	var attack_ready := false
	var ran: Array = []

	func run(index: int, id: String) -> bool:
		ran = [index, id]
		return true

	func list(index: int) -> Array:
		var rows: Array = []
		if session.tile(index).has("muster"):
			rows = [{"id": "muster_march", "label": "Attack…"}, {"id": "muster_clear", "label": "Disband Flag"}]
		if attack_ready:
			rows.append({"id": "attack", "label": "Launch Attack", "disabled": true, "en_route": true})
		return TileBarRoles.arrange(menu.fold(index, rows))


class TilePanel extends Node:
	func set_status(_status: Dictionary) -> void: pass
	func set_extras(_extras: Dictionary) -> void: pass


class Bar extends Node:
	var _tile := TilePanel.new()
	var ids: Array = []

	func show_tile_live(_title: String, _detail: String, _owner: String, _color: Color, actions: Array) -> void:
		ids = actions.map(func(row: Dictionary) -> String: return String(row["id"]))
		_tile.set_meta("wanted", true)


class Ground extends Node:
	var marked := Vector2i(-1, -1)

	func set_selected_tile(x: int, y: int) -> void:
		marked = Vector2i(x, y)


class Host extends Node:
	var hud := Bar.new()
	var terrain := Ground.new()
	var selected := -1


static func run(check: Callable) -> void:
	var session := MarchParityTest._session()
	for layer: PackedByteArray in [session.world.biome, session.world.region, session.world.shade, session.world.hills, session.world.resource]:
		layer.resize(session.world.terrain.size())
	var flag := MarchParityTest._at(13, 10)
	var other := MarchParityTest._at(15, 10)
	for index: int in [flag, other]:
		session.tiles[index] = {"terrain": "LAND", "ownerId": "me", "ownershipState": "SETTLED"}
		session.explored[index] = true
	session.tiles[flag]["muster"] = {"ownerId": "me", "amount": 130, "mode": "HOLD", "setAt": 1.0}
	var game := LiveGame.new()
	var host := Host.new()
	var rows := Rows.new()
	var menu := game.orders.more.flag_menu
	game.host = host
	game.session = session
	game.world = session.world
	game.territory = Territory.new()
	game.territory.setup_live(session.world, [], "me")
	game.actions = rows
	rows.setup(session, session.world, game.territory)
	rows.menu = menu
	game.orders.game = game
	game.orders.session = session
	game.orders.world = session.world
	game.orders.state.setup(session, session.world)
	menu.setup(game.orders)
	var open := func() -> bool: return "muster_clear" in host.hud.ids

	game.tap(flag)
	check.call(open.call(), "tapping your flag opens its menu")
	rows.list(other)
	game.select(flag)
	check.call(open.call(), "listing another tile (town plates) leaves the menu open")
	menu.run(flag, "flag_menu")
	check.call(not open.call(), "the Flag button closes the menu")
	game.select(flag)
	check.call(not open.call(), "a repaint doesn't reopen a closed menu")
	game.tap(flag)
	check.call(open.call(), "tapping the flag again opens it again")
	menu.run(flag, "flag_menu")
	host.hud._tile.set_meta("wanted", false)
	game.select(flag)
	check.call(open.call(), "showing a dismissed panel again is a new selection")
	game.tap(other)
	check.call(host.hud.ids.is_empty(), "a tile without a flag has no menu")
	host.selected = other
	game.focus(flag)
	game._on_action("muster_clear")
	check.call(open.call() and host.terrain.marked == Vector2i(13, 10) and rows.ran == [flag, "muster_clear"], "a side panel's flag row opens that flag's menu, and Disband hits that flag")
	rows.attack_ready = true
	game.tap(flag)
	check.call("flag_menu" in host.hud.ids and not open.call(), "an attack in the gold slot keeps the menu closed")

	host.hud._tile.free()
	host.hud.free()
	host.terrain.free()
	host.free()
	game.free()
