"""A second CTFd for filming the promo, on its own database copy and its own cache.

The dev server's filesystem cache lives at a fixed path (.data/filesystem_cache),
so a second server with the stock config would share cached pages and settings
with it. This one points the database and the cache into the work folder.

  python design/promo/tools/film_server.py --work "<work dir>" [--port 4001]
  python design/promo/tools/film_server.py --work "<work dir>" --seed [--mode users]  # build film.db
  python design/promo/tools/film_server.py --work "<work dir>" --reset    # retake the solve

--seed copies CTFd/ctfd.db (dev data) to <work>/film.db and dresses it for
camera: made-up crew and challenge names, keepers, a film player, a timeline.
--mode users seeds the solo version instead: the CTF in users mode, every
player with a made-up handle, keepers and first bloods per player.
Nothing in CTFd/ctfd.db is changed. The film player's login is written to
<work>/film-login.txt (a test account on a local server only).
"""
import argparse
import os
import secrets
import shutil
import sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))
sys.path.insert(0, ROOT)

ap = argparse.ArgumentParser()
ap.add_argument("--work", required=True)
ap.add_argument("--port", type=int, default=4001)
ap.add_argument("--seed", action="store_true")
ap.add_argument("--mode", choices=["teams", "users"], default="teams", help="with --seed: team or solo event")
ap.add_argument("--export", action="store_true", help="write board.json for the 3D shot page")
ap.add_argument("--reset", action="store_true", help="undo the on-camera solve, for a retake")
args = ap.parse_args()
WORK = os.path.abspath(args.work)
DB = os.path.join(WORK, "film.db")

SERVE = not (args.seed or args.reset or args.export)
if SERVE:
    from gevent import monkey

    monkey.patch_all()

from CTFd.config import ServerConfig  # noqa: E402


class FilmConfig(ServerConfig):
    SQLALCHEMY_DATABASE_URI = "sqlite:///" + DB.replace("\\", "/")
    DATABASE_URL = SQLALCHEMY_DATABASE_URI
    CACHE_TYPE = "filesystem"
    CACHE_DIR = os.path.join(WORK, "cache")
    UPLOAD_FOLDER = os.path.join(WORK, "uploads")


os.makedirs(FilmConfig.CACHE_DIR, exist_ok=True)
os.makedirs(FilmConfig.UPLOAD_FOLDER, exist_ok=True)

if args.seed:
    shutil.copyfile(os.path.join(ROOT, "CTFd", "ctfd.db"), DB)
    shutil.rmtree(FilmConfig.CACHE_DIR, ignore_errors=True)
    os.makedirs(FilmConfig.CACHE_DIR, exist_ok=True)

from CTFd import create_app  # noqa: E402

app = create_app(config=FilmConfig)

if SERVE:
    app.run(debug=False, threaded=True, host="127.0.0.1", port=args.port)
    sys.exit(0)

if args.export:
    # The board as the film player sees it, for the 3D shot page (shots/world.html):
    # the same API answers the theme reads, fetched through Flask's test client.
    import json
    import re

    kv = dict(l.split("=", 1) for l in open(os.path.join(WORK, "film-login.txt")).read().splitlines() if "=" in l)
    with app.app_context():
        c = app.test_client()
        nonce = re.search(r'name="nonce"(?:[^>]*?)value="([^"]+)"', c.get("/login").get_data(as_text=True)).group(1)
        r = c.post("/login", data={"name": kv["name"], "password": kv["password"], "nonce": nonce})
        assert r.status_code in (302, 303), "login failed"
        get = lambda u: c.get(u, headers={"Content-Type": "application/json"}).get_json()
        out = {
            "challenges": get("/api/v1/challenges")["data"],
            "firstbloods": get("/api/v1/igt/firstbloods")["data"],
            "keepers": get("/api/v1/igt/keepers")["data"],
        }
        with app.test_request_context():
            from CTFd.utils import get_config

            mode = get_config("user_mode") or "teams"
        me = get(f"/api/v1/{mode}/me")["data"]
        out.update(mode=mode, me=me["id"], me_name=me["name"])
    with open(os.path.join(WORK, "board.json"), "w") as f:
        json.dump(out, f)
    print("board.json:", len(out["challenges"]), "challenges,", len(out["firstbloods"]), "first bloods,", len(out["keepers"]), "keepers")
    sys.exit(0)

if args.reset:
    from CTFd.cache import cache
    from CTFd.models import Challenges, Solves, Submissions, db

    with app.app_context():
        hero = Challenges.query.filter_by(name="Handshake Inlet").first()
        Solves.query.filter_by(challenge_id=hero.id).delete()
        Submissions.query.filter_by(challenge_id=hero.id).delete()
        db.session.commit()
        cache.clear()
    print("reset: Handshake Inlet unsolved again, cache cleared")
    sys.exit(0)

# ------------------------------------------------------------------ seed
import datetime as dt  # noqa: E402
import json  # noqa: E402

from CTFd.cache import cache  # noqa: E402
from CTFd.models import Challenges, Flags, Solves, Submissions, Teams, Users, db  # noqa: E402
from CTFd.utils import set_config  # noqa: E402

CREWS = [
    "Salt & Signal", "Null Pointers", "Byte Buccaneers", "Lantern Crew", "Kelp Kernel",
    "Tide Tables", "Root Mariners", "Packet Gulls", "Hex Anchors", "Fog Horn",
    "Coral Stack", "Port Knockers", "Driftwood", "Compass Rose", "Low Tide",
    "Buoyant Bits", "Gull Wing", "Deep Ping", "Reef Runners",
]
NAMES = {
    "Web": ["Cookie Jar Cove", "Header Harbour", "Lighthouse Keeper", "Redirect Reef"],
    "Cryptography": ["Mirror Lake", "Salted Shore", "Tidal Cipher", "Rotor Bay", "Keystone Isle", "Nonce Point"],
    "Exploitation": ["Stack Cliffs", "Overflow Falls", "Heap Hollow", "Format Fjord", "Ret2Reef", "Canary Cove"],
    "Forensics": ["Sunken Archive", "Bottle Message", "Wreck Log", "Ink Blot", "Silt Layers"],
    "Networking": ["Packet Pier", "Port Scan Point", "Beacon Hill", "Handshake Inlet"],
    "Reversing": ["Clockwork Crab", "Locked Chest", "Driftwood Binary", "Gearbox Grotto", "Patch Notes", "Tide Engine", "Mute Bell"],
    "Scripting": ["Message Relay", "Tally Rocks", "Shell Script Shoal"],
}
# Solo version: made-up player handles (sea words + hacker words).
HANDLES = [a + b for b, a in zip(
    ["byte", "hex", "root", "shell", "ping", "stack", "null", "bit", "port", "knot", "loop", "fuzz"] * 8,
    [x for x in ["salt", "tide", "kelp", "reef", "gull", "drift", "coral", "fog", "harbor", "anchor", "buoy", "wave"]
     for _ in range(8)],
)]
HANDLES = list(dict.fromkeys(HANDLES))
__import__("random").Random(7).shuffle(HANDLES)
LOOKS = [
    dict(body="barrel", hat="straw", eyes="happy", extra="scarf", outfit="#ff3b4e", accent="#ffc93c", skin="#f5c9a2", wave=True),
    dict(body="bean", hat="crown", eyes="dots", extra="cape", outfit="#8c7bff", accent="#62d3d0", skin="#8a5235", wave=False),
    dict(body="round", hat="ears", eyes="goggles", extra="backpack", outfit="#62d3d0", accent="#ff7eb6", skin="#ffe3cc", wave=True),
    dict(body="barrel", hat="antenna", eyes="visor", extra="none", outfit="#86d45c", accent="#4aa3ff", skin="#b9ecc9", wave=False),
    dict(body="bean", hat="beanie", eyes="happy", extra="scarf", outfit="#ff8a3d", accent="#2ec4a6", skin="#61402c", wave=True),
    dict(body="round", hat="horns", eyes="dots", extra="cape", outfit="#c45bd9", accent="#ffc93c", skin="#dfa377", wave=False),
    dict(body="bean", hat="sprout", eyes="happy", extra="backpack", outfit="#4aa3ff", accent="#ff3b4e", skin="#d7c8ff", wave=True),
    dict(body="barrel", hat="bandana", eyes="goggles", extra="none", outfit="#2ec4a6", accent="#ff8a3d", skin="#b9784f", wave=False),
    dict(body="round", hat="cap", eyes="visor", extra="scarf", outfit="#ff7eb6", accent="#8c7bff", skin="#9fe3f0", wave=True),
]
# The challenge the film player solves on camera: no solves before, so the
# solve is a real first blood (toast, keeper drop, "Captured!").
HERO_CHALLENGE = "Handshake Inlet"
HERO_FLAG = "IGT{" + "the_tide_turns" + "}"

with app.app_context():
    for i, t in enumerate(Teams.query.order_by(Teams.id).all()):
        t.name = CREWS[i % len(CREWS)] + ("" if i < len(CREWS) else f" {i}")
    by_cat = {}
    for c in Challenges.query.order_by(Challenges.id).all():
        names = NAMES.get(c.category, [])
        k = by_cat.get(c.category, 0)
        by_cat[c.category] = k + 1
        if k < len(names):
            c.name = names[k]
        c.description = "Made-up challenge for the promo film."
    db.session.commit()

    hero = Challenges.query.filter_by(name=HERO_CHALLENGE).first()
    Solves.query.filter_by(challenge_id=hero.id).delete()
    Submissions.query.filter_by(challenge_id=hero.id).delete()
    Flags.query.filter_by(challenge_id=hero.id).delete()
    db.session.add(Flags(challenge_id=hero.id, type="static", content=HERO_FLAG, data=""))

    from sqlalchemy import text

    db.session.execute(text("DELETE FROM igt_keepers"))
    keep = lambda mode, a, look, by: db.session.execute(
        text("INSERT INTO igt_keepers (mode, account_id, look, updated_by, updated) VALUES (:m, :a, :l, :u, :d)"),
        dict(m=mode, a=a, l=json.dumps(look, sort_keys=True), u=by, d=dt.datetime.utcnow()),
    )
    pw = secrets.token_urlsafe(12)
    SOLO = args.mode == "users"
    if not SOLO:
        # Keepers: varied looks for the crews that hold first bloods.
        teams = Teams.query.order_by(Teams.id).all()
        for i, t in enumerate(teams[: len(LOOKS)]):
            keep("teams", t.id, LOOKS[i], t.captain_id or 1)
        # The film player: captain of Lantern Crew.
        crew = Teams.query.filter_by(name="Lantern Crew").first()
        u = Users.query.filter_by(name="mira").first()
        if u is None:
            u = Users(name="mira", email="mira@film.test", password=pw, verified=True)
            db.session.add(u)
            db.session.flush()
        else:
            u.password = pw
        u.team_id = crew.id
        crew.captain_id = u.id
    else:
        # Solo event: players score on their own. Every player gets a made-up
        # handle; the film player is a mid-table player renamed "mira", so she
        # already has a few flags of her own on the board.
        set_config("user_mode", "users")
        players = Users.query.filter(Users.type == "user").order_by(Users.id).all()
        handles = iter(HANDLES)
        for p in players:
            p.name = next(handles)
        solves = dict(db.session.query(Solves.user_id, db.func.count(Solves.id)).group_by(Solves.user_id).all())
        ranked = sorted((p for p in players if solves.get(p.id)), key=lambda p: -solves[p.id])
        u = ranked[min(5, len(ranked) - 1)]
        u.name, u.email, u.password, u.verified = "mira", "mira@film.test", pw, True
        db.session.flush()
        # Keepers for the players holding first bloods (and mira): the house looks,
        # recoloured so no two neighbours match.
        first = {}
        for s in Solves.query.order_by(Solves.date).all():
            first.setdefault(s.challenge_id, s.user_id)
        holders = list(dict.fromkeys([u.id] + list(first.values())))
        for i, a in enumerate(holders):
            look = dict(LOOKS[i % len(LOOKS)])
            if i >= len(LOOKS):
                o = LOOKS[(i * 4 + 1) % len(LOOKS)]
                look.update(outfit=o["outfit"], accent=o["accent"], wave=not look["wave"])
            keep("users", a, look, a)
    # Brackets: plain names on camera; the player must sit in one to play.
    from CTFd.models import Brackets

    for b, name in zip(Brackets.query.order_by(Brackets.id).all(), ["University", "Open", "Student", "Guest"]):
        b.name, b.description = name, ""
    ubs = Brackets.query.filter_by(type="users").order_by(Brackets.id).all()
    if ubs:
        u.bracket_id = ubs[0].id
        if SOLO:  # every player sits in a players' bracket
            for i, p in enumerate(Users.query.filter(Users.type == "user").order_by(Users.id)):
                p.bracket_id = ubs[i % len(ubs)].id
    db.session.commit()

    # Timeline: running, with a little under five hours left on camera day.
    now = int(dt.datetime.now(dt.timezone.utc).timestamp())
    set_config("start", str(now - 19 * 3600))
    end = now + 30 * 24 * 3600
    set_config("end", str(end))
    set_config("freeze", None)
    cache.clear()

    with open(os.path.join(WORK, "film-login.txt"), "w") as f:
        f.write(f"name=mira\npassword={pw}\nmode={args.mode}\nhero={HERO_CHALLENGE} (id {hero.id})\nflag={HERO_FLAG}\nend={end}\n")
    print("seeded", DB, "mode", args.mode, "hero challenge id", hero.id, "player", u.id)
