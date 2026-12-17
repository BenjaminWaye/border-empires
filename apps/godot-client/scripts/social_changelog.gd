class_name HudScreenChangelog
extends RefCounted
## The release notes the Chronicle's Updates tab lists: exported from the web
## client's client-changelog-data.ts into data/changelog.json, newest first.
## The last visit is remembered on this device, as the web client does.

const DATA_PATH := "res://data/changelog.json"
const SEEN_PATH := "user://changelog-seen.txt"

static var _entries: Array = []


static func entries() -> Array:
	if _entries.is_empty() and FileAccess.file_exists(DATA_PATH):
		var parsed: Variant = JSON.parse_string(FileAccess.get_file_as_string(DATA_PATH))
		_entries = parsed if parsed is Array else []
	return _entries
