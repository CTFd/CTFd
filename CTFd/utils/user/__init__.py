import datetime  # noqa: I001
import re

from flask import abort
from flask import current_app as app
from flask import redirect, request, session, url_for
from flask_babel import get_locale as get_babel_locale

from CTFd.cache import cache, clear_user_session
from CTFd.constants.languages import Languages
from CTFd.constants.teams import TeamAttrs
from CTFd.constants.users import UserAttrs
from CTFd.models import Fails, Teams, Tracking, Users, db
from CTFd.utils import get_config
from CTFd.utils.security.auth import logout_user
from CTFd.utils.security.signing import hmac


def get_current_user():
    if authed():
        user = Users.query.filter_by(id=session["id"]).first()

        # Check if the session is still valid
        session_hash = session.get("hash")
        if session_hash:
            if session_hash != hmac(user.password):
                logout_user()
                if request.is_json:
                    error = 401
                else:
                    error = redirect(url_for("auth.login", next=request.full_path))
                abort(error)

        return user
    else:
        return None


def get_current_user_attrs():
    if authed():
        try:
            return get_user_attrs(user_id=session["id"])
        except TypeError:
            clear_user_session(user_id=session["id"])
            return get_user_attrs(user_id=session["id"])
    else:
        return None


@cache.memoize(timeout=300)
def get_user_attrs(user_id):
    user = Users.query.filter_by(id=user_id).first()
    if user:
        d = {}
        for field in UserAttrs._fields:
            d[field] = getattr(user, field)
        return UserAttrs(**d)
    return None


@cache.memoize(timeout=300)
def get_user_place(user_id):
    user = Users.query.filter_by(id=user_id).first()
    if user and user.account:
        return user.account.place
    return None


@cache.memoize(timeout=300)
def get_user_score(user_id):
    user = Users.query.filter_by(id=user_id).first()
    if user and user.account:
        return user.account.score
    return None


@cache.memoize(timeout=300)
def get_team_place(team_id):
    team = Teams.query.filter_by(id=team_id).first()
    if team:
        return team.place
    return None


@cache.memoize(timeout=300)
def get_team_score(team_id):
    team = Teams.query.filter_by(id=team_id).first()
    if team:
        return team.score
    return None


@cache.memoize(timeout=300)
def get_user_schema(user_id, user_type):
    from CTFd.schemas.users import UserSchema

    user = Users.query.filter_by(id=user_id).first()
    response = UserSchema(view=user_type).dump(user)
    return response


def get_user_public_api(user_id, user_type):
    from CTFd.utils.config.visibility import scores_visible

    # We cache the schema generation as it's easier to invalidate than this function response
    response = get_user_schema(user_id=user_id, user_type=user_type)
    if response.errors:
        success = False
        data = response.errors
        status_code = 400
        return success, data, status_code

    if scores_visible():
        response.data["place"] = get_user_place(user_id=user_id)
        response.data["score"] = get_user_score(user_id=user_id)
    else:
        response.data["place"] = None
        response.data["score"] = None

    success = True
    data = response.data
    status_code = 200
    return success, data, status_code


@cache.memoize(timeout=300)
def get_team_schema(team_id, user_type):
    from CTFd.schemas.teams import TeamSchema

    team = Teams.query.filter_by(id=team_id).first()
    schema = TeamSchema(view=user_type)
    response = schema.dump(team)
    return response


def get_team_public_api(team_id, user_type):
    from CTFd.utils.config.visibility import scores_visible

    # We cache the schema generation as it's easier to invalidate than this function response
    response = get_team_schema(team_id=team_id, user_type=user_type)
    if response.errors:
        success = False
        data = response.errors
        status_code = 400
        return success, data, status_code

    if scores_visible():
        response.data["place"] = get_team_place(team_id=team_id)
        response.data["score"] = get_team_score(team_id=team_id)
    else:
        response.data["place"] = None
        response.data["score"] = None

    success = True
    data = response.data
    status_code = 200
    return success, data, status_code


def get_current_team():
    if authed():
        user = get_current_user()
        return user.team
    else:
        return None


def get_current_team_attrs():
    if authed():
        try:
            user = get_user_attrs(user_id=session["id"])
        except TypeError:
            clear_user_session(user_id=session["id"])
            user = get_user_attrs(user_id=session["id"])
        if user and user.team_id:
            return get_team_attrs(team_id=user.team_id)
    return None


@cache.memoize(timeout=300)
def get_team_attrs(team_id):
    team = Teams.query.filter_by(id=team_id).first()
    if team:
        d = {}
        for field in TeamAttrs._fields:
            d[field] = getattr(team, field)
        return TeamAttrs(**d)
    return None


def get_current_user_type(fallback=None):
    if authed():
        user = get_current_user_attrs()
        if user and user.type:
            return user.type
    else:
        return fallback


def authed():
    return bool(session.get("id", False))


def is_admin():
    if authed():
        user = get_current_user_attrs()
        if user and user.type:
            return user.type == "admin"
    else:
        return False


def is_verified():
    if get_config("verify_emails"):
        user = get_current_user_attrs()
        if user:
            return user.verified
        else:
            return False
    # If config doesn't specify to verify emails, then everyone is 'verified'
    else:
        return True


def get_ip(req=None):
    """Returns the IP address of the currently in scope request. The approach is to define a list of trusted proxies
    (in this case the local network), and only trust the most recently defined untrusted IP address.
    Taken from http://stackoverflow.com/a/22936947/4285524 but the generator there makes no sense.
    The trusted_proxies regexes is taken from Ruby on Rails.

    This has issues if the clients are also on the local network so you can remove proxies from config.py.

    CTFd does not use IP address for anything besides cursory tracking of teams and it is ill-advised to do much
    more than that if you do not know what you're doing.
    """
    if req is None:
        req = request
    trusted_proxies = app.config["TRUSTED_PROXIES"]
    combined = "(" + ")|(".join(trusted_proxies) + ")"
    route = req.access_route + [req.remote_addr]
    for addr in reversed(route):
        if not re.match(combined, addr):  # IP is not trusted but we trust the proxies
            remote_addr = addr
            break
    else:
        remote_addr = req.remote_addr
    return remote_addr


def get_user_agent(req=None):
    """Returns the User-Agent of the currently in scope request truncated to 256 characters"""
    if req is None:
        req = request

    user_agent = req.headers.get("User-Agent")
    if not user_agent:
        return None

    return user_agent[:256]


def get_locale():
    # Use the user's preferred language
    if authed():
        user = get_current_user_attrs()
        if user and user.language:
            return user.language
    # Use cookie language
    cookie_lang = request.cookies.get("language")
    if cookie_lang and cookie_lang in Languages.values():
        return cookie_lang
    # Use the admin's default language
    default_locale = get_config("default_locale")
    if default_locale:
        return default_locale
    # Detect the user's browser specified language
    languages = Languages.values()
    return request.accept_languages.best_match(languages)


def get_language_tag():
    """
    BCP 47 language tag of the current page, for use in the HTML lang attribute
    """
    return str(get_babel_locale() or "en").replace("_", "-")


def get_text_direction():
    """
    Text direction (ltr or rtl) of the current page's language
    """
    locale = get_babel_locale()
    return locale.text_direction if locale else "ltr"


def get_current_user_recent_ips():
    if authed():
        return get_user_recent_ips(user_id=session["id"])
    else:
        return None


@cache.memoize(timeout=300)
def get_user_recent_ips(user_id):
    hour_ago = datetime.datetime.utcnow() - datetime.timedelta(hours=1)
    addrs = (
        Tracking.query.with_entities(Tracking.ip.distinct())
        .filter(Tracking.user_id == user_id, Tracking.date >= hour_ago)
        .all()
    )
    return {ip for (ip,) in addrs}


def get_current_user_recent_tracking():
    if authed():
        return get_user_recent_tracking(user_id=session["id"])
    else:
        return None


@cache.memoize(timeout=300)
def get_user_recent_tracking(user_id):
    hour_ago = datetime.datetime.utcnow() - datetime.timedelta(hours=1)
    entries = (
        Tracking.query.with_entities(Tracking.ip, Tracking.user_agent)
        .filter(Tracking.user_id == user_id, Tracking.date >= hour_ago)
        .all()
    )
    return {(ip, user_agent) for (ip, user_agent) in entries}


def get_wrong_submissions_per_minute(account_id, return_objects=False):
    """
    Get incorrect submissions per minute.

    TODO: CTFd 4.0 Consider removal

    :param account_id:
    :return:
    """
    one_min_ago = datetime.datetime.utcnow() + datetime.timedelta(minutes=-1)
    fails = db.session.query(Fails).filter(
        Fails.account_id == account_id, Fails.date >= one_min_ago
    )
    if return_objects:
        return fails.order_by(Fails.id.asc()).all()
    else:
        return len(fails.all())


def get_wrong_submissions_per_delta(account_id, challenge_id=None, delta=None):
    if delta is None:
        delta = datetime.timedelta(minutes=-1)
    delta_ago = datetime.datetime.utcnow() + delta
    fails = db.session.query(Fails).filter(
        Fails.account_id == account_id, Fails.date >= delta_ago
    )
    if challenge_id:
        fails = fails.filter(Fails.challenge_id == challenge_id)
    return fails.order_by(Fails.id.asc()).all()
