class_name HudScreenTownTap
extends RefCounted
## A tap on the map while no other screen is open (client-hud-v2-town-runtime.ts
## townOnMenuView, client-hud-v2-flag-tap.ts): a tap on one of our towns, or
## on a support tile of a garrisoned town of ours, opens the Town screen on it;
## a tile with our muster flag takes a second tap (the first selects the flag).
## While the screen is open, a tap on a tile of the town selects it as the
## build target; a tap anywhere else closes the screen and the map shows the
## tile as usual.

## The flagged tile the last tap selected as a flag; tapping it again opens the screen.
static var _pending_flag := -1


## True when the Town screen took the tap on `index` (the tile panel then stays shut).
static func take(screens: Node, index: int) -> bool:
	var host := screens as HudScreens
	if host == null or host.session == null:
		return false
	var open := host.is_open() and host._name == "Town"
	if host.is_open() and not open:
		return false
	var town := town_for(host.session, index)
	var flagged := town >= 0 and host.session.tile(index).get("muster") is Dictionary
	var take_it := town >= 0
	if flagged:
		take_it = _pending_flag == index
		_pending_flag = -1 if take_it else index
	else:
		_pending_flag = -1
	if not take_it:
		if open:
			host.close()
		return false
	HudScreenTown.show_focus(host, town, index)
	return true


## townForTile: our town on the tile, else the grown, garrisoned town of ours
## whose support ring holds it (an AFC keeps its own panel).
static func town_for(session: LiveSession, index: int) -> int:
	var tile := session.tile(index)
	if String(tile.get("ownerId", "")) != session.self_id:
		return -1
	if tile.get("town") is Dictionary:
		return index
	if tile.get("afc") is Dictionary:
		return -1
	return BuildCatalogState.new(session).assigned_town(index)
