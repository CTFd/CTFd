"""Gramophone music for the IGT map theme.

The music is deployment configuration, never part of the repo or the theme:
point IGT_MUSIC_DIR (environment variable or app config) at a folder that
holds the tracks and a playlist.json, and only the files listed there are
served. With no folder configured the theme plays its own house record, made
in code in the browser.

playlist.json:
    [{"file": "track-01.mp4", "title": "...", "artist": "...", "color": "#ff3b4e"}, ...]

GET /api/v1/igt/gramophone   the playlist (titles, colours, stream URLs)
GET /igt/music/<n>            track n, with range requests (seeking, streaming)

Only use music you have the rights to play at the event.
"""

import json
import logging
import os
import re

from flask import Blueprint, abort, current_app, jsonify, send_file

log = logging.getLogger(__name__)

AUDIO = {".mp3", ".m4a", ".aac", ".ogg", ".oga", ".opus", ".wav", ".flac"}
VIDEO = {".mp4", ".webm", ".m4v"}
COLOR = re.compile(r"^#[0-9a-fA-F]{6}$")
DEFAULT_COLORS = ["#ff3b4e", "#62d3d0", "#ffc93c", "#86d45c", "#8c7bff", "#ff8a3d", "#4aa3ff", "#ff7eb6"]

_cache = {"key": None, "tracks": []}


def music_dir():
    path = os.environ.get("IGT_MUSIC_DIR") or current_app.config.get("IGT_MUSIC_DIR")
    if path and os.path.isdir(path):
        return os.path.abspath(path)
    return None


def load_tracks():
    """The validated playlist, re-read when playlist.json changes."""
    folder = music_dir()
    if not folder:
        return []
    manifest = os.path.join(folder, "playlist.json")
    try:
        key = (folder, os.path.getmtime(manifest))
    except OSError:
        return []
    if _cache["key"] == key:
        return _cache["tracks"]
    try:
        with open(manifest, encoding="utf-8") as f:
            raw = json.load(f)
    except (OSError, ValueError):
        log.warning("igt_gramophone: unreadable playlist.json in %s", folder)
        raw = []
    tracks = []
    for entry in raw if isinstance(raw, list) else []:
        if not isinstance(entry, dict):
            continue
        name = entry.get("file")
        # A bare file name inside the folder: no paths, no traversal.
        if not isinstance(name, str) or os.path.basename(name) != name:
            continue
        ext = os.path.splitext(name)[1].lower()
        path = os.path.join(folder, name)
        if ext not in AUDIO | VIDEO or not os.path.isfile(path):
            continue
        color = entry.get("color")
        if not isinstance(color, str) or not COLOR.match(color):
            color = DEFAULT_COLORS[len(tracks) % len(DEFAULT_COLORS)]
        tracks.append(
            {
                "title": str(entry.get("title") or os.path.splitext(name)[0])[:120],
                "artist": str(entry.get("artist") or "")[:120],
                "color": color.lower(),
                "video": ext in VIDEO,
                "path": path,
            }
        )
    _cache.update(key=key, tracks=tracks)
    return tracks


igt_gramophone = Blueprint("igt_gramophone", __name__)


@igt_gramophone.route("/api/v1/igt/gramophone", methods=["GET"])
def playlist():
    tracks = [
        {
            "id": i,
            "title": t["title"],
            "artist": t["artist"],
            "color": t["color"],
            "video": t["video"],
            "src": f"/igt/music/{i}",
        }
        for i, t in enumerate(load_tracks())
    ]
    return jsonify({"success": True, "data": {"tracks": tracks}})


@igt_gramophone.route("/igt/music/<int:track_id>", methods=["GET"])
def track(track_id):
    tracks = load_tracks()
    if track_id < 0 or track_id >= len(tracks):
        abort(404)
    # conditional=True answers Range requests, so players can seek and stream.
    return send_file(tracks[track_id]["path"], conditional=True, max_age=3600)


def load(app):
    app.register_blueprint(igt_gramophone)
