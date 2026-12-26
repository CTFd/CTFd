"""First blood for the IGT map theme.

GET /api/v1/igt/firstbloods
    The first solver of every visible challenge, with the same visibility rules
    as CTFd's own solve lists (hidden and banned accounts never count, the
    scoreboard freeze applies to non-admins).

Live broadcast
    When a correct flag is the first valid solve of its challenge, an
    `igt-firstblood` server-sent event goes out on CTFd's /events stream, so
    every open page can show it at once. Nothing is written to the
    notifications table.
"""

import datetime
import logging

from flask import Blueprint, current_app, jsonify, request
from sqlalchemy import func

from CTFd.cache import cache
from CTFd.models import Challenges, Solves, db
from CTFd.utils import get_config
from CTFd.utils.config.visibility import (
    accounts_visible,
    challenges_visible,
    scores_visible,
)
from CTFd.utils.dates import isoformat
from CTFd.utils.modes import generate_account_url, get_model
from CTFd.utils.user import get_current_user, is_admin

log = logging.getLogger(__name__)

CACHE_KEY = "igt_firstbloods_v2"
CACHE_SECONDS = 30
ATTEMPT_PATH = "/api/v1/challenges/attempt"


def is_anonymized(challenge):
    """True when some players cannot see this challenge's name: it sits behind
    prerequisites and is either fully hidden or shown as "???". Only
    anonymize="preview" shows the real name to everyone, so only then may a
    message that reaches every player name it."""
    reqs = challenge.requirements or {}
    return bool(reqs.get("prerequisites")) and reqs.get("anonymize") != "preview"


def challenge_fields(challenge):
    if is_anonymized(challenge):
        return {"challenge": None, "category": None, "value": None}
    return {
        "challenge": challenge.name,
        "category": challenge.category,
        "value": challenge.value,
    }


def _freeze_dt():
    freeze = get_config("freeze")
    if freeze:
        return datetime.datetime.utcfromtimestamp(int(freeze))
    return None


def first_bloods(apply_freeze=True):
    Model = get_model()
    valid = (Model.banned == False, Model.hidden == False)  # noqa: E712

    firsts = (
        db.session.query(
            Solves.challenge_id.label("challenge_id"),
            func.min(Solves.date).label("first"),
        )
        .join(Model, Solves.account_id == Model.id)
        .join(Challenges, Solves.challenge_id == Challenges.id)
        .filter(*valid, Challenges.state == "visible")
    )
    freeze = _freeze_dt() if apply_freeze else None
    if freeze:
        firsts = firsts.filter(Solves.date < freeze)
    firsts = firsts.group_by(Solves.challenge_id).subquery()

    rows = (
        db.session.query(Solves.challenge_id, Solves.account_id, Solves.date, Model.name)
        .join(
            firsts,
            (Solves.challenge_id == firsts.c.challenge_id)
            & (Solves.date == firsts.c.first),
        )
        .join(Model, Solves.account_id == Model.id)
        .filter(*valid)
        .order_by(Solves.date.asc())
        .all()
    )

    ids = {r[0] for r in rows}
    chals = (
        {c.id: c for c in Challenges.query.filter(Challenges.id.in_(ids)).all()}
        if ids
        else {}
    )

    out = {}
    for challenge_id, account_id, date, name in rows:
        if challenge_id in out:
            continue
        out[challenge_id] = {
            "challenge_id": challenge_id,
            **challenge_fields(chals[challenge_id]),
            "account_id": account_id,
            "name": name,
            "date": isoformat(date),
            "account_url": generate_account_url(account_id=account_id),
        }
    return list(out.values())


def cached_first_bloods(apply_freeze):
    key = f"{CACHE_KEY}:{int(apply_freeze)}"
    data = cache.get(key)
    if data is None:
        data = first_bloods(apply_freeze=apply_freeze)
        cache.set(key, data, timeout=CACHE_SECONDS)
    return data


def clear_cache():
    cache.delete(f"{CACHE_KEY}:0")
    cache.delete(f"{CACHE_KEY}:1")


igt_api = Blueprint("igt_firstblood", __name__)


@igt_api.route("/api/v1/igt/firstbloods", methods=["GET"])
def list_first_bloods():
    if not challenges_visible():
        return jsonify({"success": False, "errors": {"": ["Forbidden"]}}), 403
    if not (scores_visible() and accounts_visible()):
        return jsonify({"success": True, "data": []})
    # ?public=1 shows what players see, for a venue screen logged in as admin.
    raw = is_admin() and not request.args.get("public")
    return jsonify({"success": True, "data": cached_first_bloods(apply_freeze=not raw)})


def _broadcast_allowed():
    # Every logged-in page receives /events, so only broadcast when everyone
    # could see the scoreboard and team names anyway.
    return get_config("score_visibility") in ("public", "private") and get_config(
        "account_visibility"
    ) in ("public", "private")


def _after_attempt(response):
    try:
        if (
            request.method != "POST"
            or request.path != ATTEMPT_PATH
            or response.status_code != 200
        ):
            return response
        body = response.get_json(silent=True) or {}
        if (body.get("data") or {}).get("status") != "correct":
            return response

        clear_cache()
        if not _broadcast_allowed():
            return response

        freeze = _freeze_dt()
        if freeze and datetime.datetime.utcnow() >= freeze:
            return response

        user = get_current_user()
        if user is None or user.type == "admin" or user.hidden or user.banned:
            return response
        account = user.account
        if account is None or account.hidden or account.banned:
            return response

        payload = request.get_json(silent=True) or request.form or {}
        challenge_id = int(payload.get("challenge_id"))
        challenge = Challenges.query.filter_by(id=challenge_id).first()
        if challenge is None or challenge.state != "visible":
            return response

        Model = get_model()
        solves = (
            Solves.query.join(Model, Solves.account_id == Model.id)
            .filter(
                Solves.challenge_id == challenge_id,
                Model.banned == False,  # noqa: E712
                Model.hidden == False,  # noqa: E712
            )
            .order_by(Solves.date.asc())
            .limit(2)
            .all()
        )
        if len(solves) != 1 or solves[0].account_id != account.id:
            return response

        current_app.events_manager.publish(
            data={
                "challenge_id": challenge.id,
                **challenge_fields(challenge),
                "account_id": account.id,
                "name": account.name,
                "account_url": generate_account_url(account_id=account.id),
                "date": isoformat(solves[0].date),
            },
            type="igt-firstblood",
        )
    except Exception:  # never break a flag submission because of a broadcast
        log.exception("igt_firstblood: broadcast failed")
    return response


def load(app):
    app.register_blueprint(igt_api)
    app.after_request(_after_attempt)
