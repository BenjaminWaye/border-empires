class_name ChargeTestInject
extends Node
## --charges-test=<json file>: test flag for House Charges. The local server only
## pushes HOUSE_CHARGES after an AFC lands, which a test player cannot do, so
## three seconds in (with --charges-fresh, after forgetting what earlier runs were told) this feeds the session the file's HOUSE_CHARGES message as if
## it had arrived on the socket. Nothing is fabricated in the client. Then, per flag,
## at five seconds: --charges-open (the Charges screen), --charges-profile (your
## profile), --charges-focus=<id prefix> (Show on map); at seven: --charges-swap=<id
## prefix> (tap that card's Keep button), then at nine --charges-save (press Save)
## and --charges-reply=<json file> (the server's answer to it, as a push).

var game: LiveGame
var _clock := 0.0
var _stage := 0


static func attach(live: LiveGame) -> void:
	if not live.host._args.has("charges-test"):
		return
	var node := ChargeTestInject.new()
	node.game = live
	node.name = "ChargeTestInject"
	live.add_child(node)


func _feed(path: String) -> void:
	var body: Variant = JSON.parse_string(FileAccess.get_file_as_string(path))
	if body is Dictionary:
		game.session.raw.emit("HOUSE_CHARGES", body)


func _process(delta: float) -> void:
	_clock += delta
	if game.session.home < 0:
		return
	if FlowGame.current != null and FlowGame.current.afc != null and FlowGame.current.afc.is_open:
		FlowGame.current.afc.call("_dismiss")  # the AFC-offline notice a test player starts under
	var args: Dictionary = game.host._args
	var st := ChargeState.of(game.session)
	if args.has("charges-snap") and _clock > float(args.get("charges-snap-at", "9")) and _stage < 99:
		_stage = 99  # a timed capture: the pointer and the draw only last seconds, which frame counts miss
		game.host.get_viewport().get_texture().get_image().save_png(String(args["charges-snap"]))
		get_tree().quit()
		return
	if _stage == 99:
		return
	if _stage == 0 and _clock > 3.0:
		_stage = 1
		if args.has("charges-fresh"):  # forget what an earlier run was told
			for key in ["handled", "pointer", "tip"]:
				FlowStore.write(ChargeState.SECTION, "%s:%s" % [key, game.session.self_id], "")
		_feed(String(args["charges-test"]))
	elif _stage == 1 and _clock > 5.0:
		_stage = 2
		if args.has("charges-dismiss"):  # the sealed note's x: the crest pointer
			st.mark_handled()
			st.pointer_showing()
		if args.has("charges-open"):
			game.open_screen("Charges")
		elif args.has("charges-profile"):
			game.open_screen("Profile")
		elif args.has("charges-focus"):
			for charge: Dictionary in st.charges():
				if String(charge["id"]).begins_with(String(args["charges-focus"])):
					st.mark_handled()
					st.show_on_map(charge)
	elif _stage == 2 and _clock > 7.0:
		_stage = 3
		if args.has("charges-swap"):
			for prefix: String in String(args["charges-swap"]).split(","):
				for charge: Dictionary in st.charges():
					if String(charge["id"]).begins_with(prefix):
						st.pick(String(charge["id"]))
	elif _stage == 3 and _clock > 9.0:
		_stage = 4
		if args.has("charges-save"):
			st.save()
		if args.has("charges-reply"):
			_feed(String(args["charges-reply"]))
