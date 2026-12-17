class_name LiveClient
extends Node
## One WebSocket to the game server, speaking its JSON messages. Sends AUTH as
## soon as the socket opens; everything the server says comes out of `message`.
## A large login message may arrive cut into raw-text frames
## ("\u001eIC<index>/<count>/<totalChars>|<data>", see
## packages/shared/src/init-transfer); they are joined here.

signal message(type: String, body: Dictionary)
signal closed(reason: String)

const FRAME_MARK := "\u001eIC"

var _socket := WebSocketPeer.new()
var _token := ""
## Extra AUTH fields (a hosted sector's `sectorTicket`); set before the socket opens.
var auth_extra := {}
var _chunked := false
var _authed := false
var _started := false
var _closed := false
var _parts: Array[String] = []
var _part_count := 0
## Messages that arrive while a cut-up login message is still coming in.
var _held: Array = []


## `chunked` asks the server to cut a large login message into frames, as the
## hosted servers expect of a client.
func connect_to(url: String, token: String, chunked := false) -> Error:
	_token = token
	_chunked = chunked
	# The first message carries the player's whole view of the world.
	_socket.inbound_buffer_size = 64 * 1024 * 1024
	_socket.max_queued_packets = 8192
	_started = true
	return _socket.connect_to_url(url)


func is_open() -> bool:
	return _socket.get_ready_state() == WebSocketPeer.STATE_OPEN


func send(body: Dictionary) -> void:
	if is_open():
		_socket.send_text(JSON.stringify(body))


func _process(_delta: float) -> void:
	if not _started or _closed:
		return
	_socket.poll()
	var state := _socket.get_ready_state()
	if state == WebSocketPeer.STATE_OPEN:
		if not _authed:
			_authed = true
			var auth := {"type": "AUTH", "token": _token}
			if _chunked:
				auth["initChunking"] = true
			auth.merge(auth_extra)
			send(auth)
		while _socket.get_available_packet_count() > 0:
			_take(_socket.get_packet().get_string_from_utf8())
	elif state == WebSocketPeer.STATE_CLOSED:
		_closed = true
		var reason := _socket.get_close_reason()
		closed.emit(reason if reason != "" else ("connection closed (%d)" % _socket.get_close_code() if _authed else "could not reach the server"))


func _take(text: String) -> void:
	if text.begins_with(FRAME_MARK):
		var bar := text.find("|")
		var head := text.substr(FRAME_MARK.length(), bar - FRAME_MARK.length()).split("/")
		if bar < 0 or head.size() != 3 or int(head[0]) != (0 if int(head[0]) == 0 else _parts.size()) or (int(head[0]) > 0 and int(head[1]) != _part_count):
			# A broken sequence: drop it and let what was held through.
			_parts.clear()
			var stranded := _held
			_held = []
			for later: String in stranded:
				_dispatch(later)
			return
		if int(head[0]) == 0:
			_parts.clear()
			_part_count = int(head[1])
		_parts.append(text.substr(bar + 1))
		if _parts.size() == _part_count:
			var whole := "".join(_parts)
			_parts.clear()
			_dispatch(whole)
			var held := _held
			_held = []
			for later: String in held:
				_dispatch(later)
		return
	if not _parts.is_empty():
		_held.append(text)
		return
	_dispatch(text)


func _dispatch(text: String) -> void:
	var parsed: Variant = JSON.parse_string(text)
	if parsed is Dictionary and parsed.has("type"):
		message.emit(String(parsed["type"]), parsed)
