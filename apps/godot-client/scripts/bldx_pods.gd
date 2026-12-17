class_name BldxPods
extends Node
## Row M34: the parts-pod deliveries (client-map-3d-construction-presentation.ts
## addSite, client-construction-afc-offset.ts). When one of your structures or
## forts passes into its next build phase, the owner's home AFC prints a pod
## and its courier drone flies it to the site's parts stack (BldxPodFlight,
## drawn by BldxPodDraw into BldxPodLayers). A site seen for the first time
## (scrolling into view, a reconnect) has no previous phase and so gets no pod;
## a stalled (paused or overdue) build and a removal get none; an owner whose
## AFC is not known gets none (parts are never conjured at the site). The stack
## stands empty until the pod has set its crates down (awaiting). The same
## start-from-the-command-path rule as the web: this runs from the tile books
## the server feeds, so the caster's own client plays it too.
##
## OrdersMap calls `track` for each of your builds every frame and asks
## `awaiting` before it draws the crates.

## The parts stack's middle, tile-centre relative (stackCenterFor of the default layout).
## The records the web flies pods to (economic structures and forts; a tower or battery only gets the crew and crates).
const PODS_FOR := ["economicStructure", "fort"]
## stackCenterFor(FORT_CONSTRUCTION_LAYOUT): inside the fort walls.
const FORT_STACK := Vector3(-0.125, 0, -0.285)
const STACK := Vector3(-0.355, 0.0, -0.355)

static var current: BldxPods

var _session: LiveSession
var _world: WorldData
var _layers := BldxPodLayers.new()
## {tile index, land Vector3, plan BldxPodFlight, started ms, seed}.
var _entries: Array = []
## tile index -> [phase last seen, frame last seen].
var _phase := {}
var _prune := 0.0


func _init(live: LiveSession, world: WorldData) -> void:
	_session = live
	_world = world
	set_process(false)


func _enter_tree() -> void:
	current = self
	if _layers.get_parent() == null:
		add_child(_layers)


func _exit_tree() -> void:
	if current == self:
		current = null


## Called every frame for each of your builds with its phase (0..3).
static func track(index: int, field: String, overlay: Dictionary, phase: int, building: bool, stalled: bool, ground: Vector3, started: float, ends: float) -> void:
	if current != null:
		current._track(index, field, overlay, phase, building, stalled, ground, started, ends)


## True while a pod bound for `index` has not yet set its crates down.
static func awaiting(index: int) -> bool:
	if current == null or current._entries.is_empty():
		return false
	var now := float(Time.get_ticks_msec())
	for entry: Dictionary in current._entries:
		if entry["index"] == index and not (entry["plan"] as BldxPodFlight).crates_delivered(now - float(entry["started"])):
			return true
	return false


func _track(index: int, field: String, overlay: Dictionary, phase: int, building: bool, stalled: bool, ground: Vector3, started: float, ends: float) -> void:
	var frame := Engine.get_process_frames()
	var before: Variant = _phase.get(index)
	_phase[index] = [phase, frame]
	set_process(true)
	if before == null or not field in PODS_FOR or not building or stalled or phase <= int(before[0]) or _entries.size() >= BldxPodLayers.MAX_PODS:
		return
	var offset: Variant = _afc_offset(index, String(_session.tile(index).get("ownerId", "")))
	if offset == null:
		return
	var budget := BldxPodFlight.transit_budget((ends - started) / 4.0)
	var stack := FORT_STACK if field == "fort" else STACK
	if OS.has_environment("BLDX_DEBUG"):
		print("bldx pod site ", index, " owner ", _session.tile(index).get("ownerId", ""), " afc offset ", offset)
	var from := offset as Vector2 - Vector2(stack.x, stack.z)  # the pod starts at the AFC, relative to the stack
	_entries.append({"index": index, "land": ground + stack, "plan": BldxPodFlight.plan(from.x, from.y, budget), "started": float(Time.get_ticks_msec()), "seed": randf() * 1000.0})


## afcOffsetForSite: tile offset (wrap-aware) from the site to its owner's home AFC
## (earliest activatedAt, the tile key breaking ties), or null when none is known.
func _afc_offset(index: int, owner: String) -> Variant:
	var best := -1
	var best_at := 0.0
	var best_key := ""
	for tile: int in _session.afc_tiles:
		var state := _session.tile(tile)
		var afc: Variant = state.get("afc")
		if not (afc is Dictionary) or String(afc.get("ownerId", "")) != owner or String(state.get("ownerId", "")) != owner:
			continue
		var at := float(afc.get("activatedAt", 0))
		var key := "%d,%d" % [tile % _world.width, tile / _world.width]
		if best < 0 or at < best_at or (at == best_at and key < best_key):
			best = tile
			best_at = at
			best_key = key
	if best < 0:
		return null
	var size := Vector2(_world.width, _world.height)
	return WorldWrap.delta(Vector2(index % _world.width, index / _world.width), Vector2(best % _world.width, best / _world.width), size)


func _process(delta: float) -> void:
	var now := float(Time.get_ticks_msec())
	_prune += delta
	if _prune > 1.0:
		_prune = 0.0
		var frame := Engine.get_process_frames()
		for index: int in _phase.keys():
			if frame - int(_phase[index][1]) > 8:
				_phase.erase(index)
	if _entries.is_empty():
		_layers.begin()
		_layers.end()
		set_process(not _phase.is_empty())
		return
	_layers.begin()
	for i in range(_entries.size() - 1, -1, -1):
		var entry: Dictionary = _entries[i]
		var plan: BldxPodFlight = entry["plan"]
		var age := maxf(0.0, now - float(entry["started"]))
		if age >= plan.end_at:
			_entries.remove_at(i)
			continue
		var land: Vector3 = entry["land"]
		var since := age - plan.touchdown_at
		if since < BldxPodFlight.UNPACK_MS:
			BldxPodDraw.pod(_layers, land, plan, float(entry["seed"]), age, since)
			BldxPodDraw.pod_effects(_layers, land, plan, age, since)
		BldxPodDraw.drone(_layers, land, plan, float(entry["seed"]), age)
	_layers.end()
