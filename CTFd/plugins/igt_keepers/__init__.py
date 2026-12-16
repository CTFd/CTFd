"""Keepers for the IGT map theme.

Every account (a team in teams mode, a player in users mode) has a keeper:
the little islander that holds the flags it took first blood on. Without a
saved choice the theme builds one from the account id; a team's captain (or
the player, in users mode) can pick the parts and colours instead.

GET   /api/v1/igt/keepers       every saved keeper of a visible account
GET   /api/v1/igt/keepers/me    your account's keeper and whether you may edit it
PATCH /api/v1/igt/keepers/me    {"look": {...}} saves, {"look": null} goes back to automatic

The parts and colours below must match assets/js/map/keeper.js in the theme.
"""

import datetime
import json
import logging

from flask import Blueprint, jsonify, request

from CTFd.cache import cache
from CTFd.models import db
from CTFd.utils import get_config
from CTFd.utils.config.visibility import accounts_visible
from CTFd.utils.decorators import authed_only, ratelimit
from CTFd.utils.modes import TEAMS_MODE, get_model
from CTFd.utils.user import get_current_user

log = logging.getLogger(__name__)

BODIES = ["bean", "barrel", "round"]
HATS = ["cap", "beanie", "straw", "bandana", "ears", "crown", "antenna", "horns", "sprout", "bare"]
EYES = ["dots", "goggles", "visor", "happy"]
EXTRAS = ["scarf", "backpack", "cape", "none"]
OUTFITS = ["#ff3b4e", "#62d3d0", "#ffc93c", "#86d45c", "#8c7bff", "#ff8a3d", "#4aa3ff", "#ff7eb6", "#2ec4a6", "#c45bd9"]
SKINS = ["#ffe3cc", "#f5c9a2", "#dfa377", "#b9784f", "#8a5235", "#61402c", "#b9ecc9", "#d7c8ff", "#9fe3f0"]

CHOICES = {
    "body": BODIES,
    "hat": HATS,
    "eyes": EYES,
    "extra": EXTRAS,
    "outfit": OUTFITS,
    "accent": OUTFITS,
    "skin": SKINS,
}

CACHE_KEY = "igt_keepers_v1"
CACHE_SECONDS = 60


class IgtKeeper(db.Model):
    __tablename__ = "igt_keepers"
    # "teams" or "users": switching the CTF's mode must not hand a team's
    # keeper to the player with the same id.
    mode = db.Column(db.String(8), primary_key=True)
    account_id = db.Column(db.Integer, primary_key=True)
    look = db.Column(db.Text, nullable=False)
    updated_by = db.Column(db.Integer)
    updated = db.Column(db.DateTime, default=datetime.datetime.utcnow)


def clean_look(raw):
    """A complete, valid look from untrusted input, or None."""
    if not isinstance(raw, dict):
        return None
    out = {}
    for key, allowed in CHOICES.items():
        value = raw.get(key)
        if not isinstance(value, str):
            return None
        value = value.lower()
        if value not in allowed:
            return None
        out[key] = value
    if out["accent"] == out["outfit"]:
        return None
    out["wave"] = bool(raw.get("wave"))
    return out


def mode():
    return get_config("user_mode") or TEAMS_MODE


def saved_keepers():
    key = f"{CACHE_KEY}:{mode()}"
    data = cache.get(key)
    if data is None:
        Model = get_model()
        rows = (
            db.session.query(IgtKeeper.account_id, IgtKeeper.look)
            .join(Model, IgtKeeper.account_id == Model.id)
            .filter(
                IgtKeeper.mode == mode(),
                Model.banned == False,  # noqa: E712
                Model.hidden == False,  # noqa: E712
            )
            .all()
        )
        data = {}
        for account_id, look in rows:
            try:
                parsed = clean_look(json.loads(look))
            except ValueError:
                parsed = None
            if parsed:
                data[str(account_id)] = parsed
        cache.set(key, data, timeout=CACHE_SECONDS)
    return data


def my_account():
    """(account_id, may_edit) for the logged-in player."""
    user = get_current_user()
    if user is None:
        return None, False
    if mode() == TEAMS_MODE:
        team = user.team
        if team is None:
            return None, False
        return team.id, team.captain_id == user.id
    return user.id, True


igt_keepers = Blueprint("igt_keepers", __name__)


@igt_keepers.route("/api/v1/igt/keepers", methods=["GET"])
def list_keepers():
    if not accounts_visible():
        return jsonify({"success": True, "data": {}})
    return jsonify({"success": True, "data": saved_keepers()})


@igt_keepers.route("/api/v1/igt/keepers/me", methods=["GET"])
@authed_only
def my_keeper():
    account_id, may_edit = my_account()
    if account_id is None:
        return jsonify({"success": True, "data": {"account_id": None, "look": None, "can_edit": False}})
    row = IgtKeeper.query.filter_by(mode=mode(), account_id=account_id).first()
    look = None
    if row is not None:
        try:
            look = clean_look(json.loads(row.look))
        except ValueError:
            look = None
    return jsonify(
        {"success": True, "data": {"account_id": account_id, "look": look, "can_edit": may_edit}}
    )


@igt_keepers.route("/api/v1/igt/keepers/me", methods=["PATCH"])
@authed_only
@ratelimit(method="PATCH", limit=30, interval=60)
def save_my_keeper():
    account_id, may_edit = my_account()
    if account_id is None:
        return jsonify({"success": False, "errors": {"": ["Join a team first"]}}), 400
    if not may_edit:
        return jsonify({"success": False, "errors": {"": ["Only your team captain can change the keeper"]}}), 403

    body = request.get_json(silent=True) or {}
    if "look" not in body:
        return jsonify({"success": False, "errors": {"look": ["Missing look"]}}), 400

    row = IgtKeeper.query.filter_by(mode=mode(), account_id=account_id).first()
    if body["look"] is None:
        if row is not None:
            db.session.delete(row)
            db.session.commit()
        look = None
    else:
        look = clean_look(body["look"])
        if look is None:
            return jsonify({"success": False, "errors": {"look": ["Pick one of the offered parts and colours"]}}), 400
        if row is None:
            row = IgtKeeper(mode=mode(), account_id=account_id)
            db.session.add(row)
        row.look = json.dumps(look, sort_keys=True)
        row.updated_by = get_current_user().id
        row.updated = datetime.datetime.utcnow()
        db.session.commit()

    cache.delete(f"{CACHE_KEY}:{mode()}")
    return jsonify({"success": True, "data": {"account_id": account_id, "look": look, "can_edit": True}})


def load(app):
    # Only this plugin's table, and only if it isn't there yet (any database).
    IgtKeeper.__table__.create(bind=db.engine, checkfirst=True)
    app.register_blueprint(igt_keepers)
