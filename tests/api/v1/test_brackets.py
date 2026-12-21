from CTFd.models import Brackets, Teams, Users
from tests.helpers import (
    create_ctfd,
    destroy_ctfd,
    gen_bracket,
    gen_team,
    gen_user,
    login_as_user,
    register_user,
)


def test_brackets_get_api():
    """Test that brackets API GET endpiont is behaving propertly"""
    app = create_ctfd()
    with app.app_context():
        gen_bracket(app.db, name="players1")
        with app.test_client() as client:
            client.get("/register")
            with client.session_transaction() as sess:
                data = {
                    "name": "user",
                    "email": "user@examplectf.com",
                    "password": "password",
                    "bracket_id": 1,
                    "nonce": sess.get("nonce"),
                }
            client.post("/register", data=data)
            client = login_as_user(app, raise_for_error=True)
            r = client.get("/api/v1/brackets?type=users")
            resp = r.get_json()
            print(resp)
            assert r.status_code == 200
            assert resp["data"][0]["name"] == "players1"
            assert resp["data"][0]["description"] == "players who are part of the test"
    destroy_ctfd(app)


def test_brackets_post_api():
    """Test that brackets API POST endpiont is behaving propertly"""
    app = create_ctfd()
    with app.app_context():
        data = {
            "name": "testplayers",
            "description": "Test players bracket",
            "type": "users",
        }
        register_user(app)
        with login_as_user(app) as client:
            r = client.post("/api/v1/brackets", json=data)
            assert r.status_code == 403
            assert Brackets.query.count() == 0

        with login_as_user(app, name="admin") as client:
            r = client.post("/api/v1/brackets", json=data)
            assert r.status_code == 200
            assert Brackets.query.count() == 1
    destroy_ctfd(app)


def test_brackets_patch_api():
    """Test that brackets API PATCH endpiont is behaving propertly"""
    app = create_ctfd()
    with app.app_context():
        gen_bracket(app.db, name="players1")
        assert Brackets.query.count() == 1

        register_user(app, bracket_id=1)
        with login_as_user(app) as client:
            r = client.patch("/api/v1/brackets/1", json={"name": "newplayers"})
            assert r.status_code == 403
            assert Brackets.query.filter_by(id=1).first().name == "players1"

        with login_as_user(app, name="admin") as client:
            r = client.patch("/api/v1/brackets/1", json={"name": "newplayers"})
            assert r.status_code == 200
            assert Brackets.query.filter_by(id=1).first().name == "newplayers"
    destroy_ctfd(app)


def test_brackets_delete_api():
    """Test that brackets API DELETE endpiont is behaving propertly"""
    app = create_ctfd()
    with app.app_context():
        gen_bracket(app.db, name="players1")
        assert Brackets.query.count() == 1

        register_user(app, bracket_id=1)
        with login_as_user(app) as client:
            r = client.delete("/api/v1/brackets/1", json="")
            assert r.status_code == 403
            assert Brackets.query.count() == 1

        with login_as_user(app, name="admin") as client:
            r = client.delete("/api/v1/brackets/1", json="")
            print(r.get_json())
            assert r.status_code == 200
            assert Brackets.query.count() == 0
    destroy_ctfd(app)


def test_user_bracket_changing():
    """Test that admins can change user's brackets via the API"""
    app = create_ctfd()
    with app.app_context():
        gen_bracket(app.db, name="players1")
        gen_bracket(app.db, name="players2")
        with app.test_client() as client:
            client.get("/register")
            with client.session_transaction() as sess:
                data = {
                    "name": "user",
                    "email": "user@examplectf.com",
                    "password": "password",
                    "bracket_id": 1,
                    "nonce": sess.get("nonce"),
                }
            client.post("/register", data=data)
        with login_as_user(app, name="admin") as client:
            assert Users.query.filter_by(id=2).first().bracket_id == 1
            r = client.patch("/api/v1/users/2", json={"bracket_id": 2})
            assert r.status_code == 200
            assert Users.query.filter_by(id=2).first().bracket_id == 2
    destroy_ctfd(app)


def test_user_bracket_name_in_api():
    """Test that the users API includes the user's bracket name"""
    app = create_ctfd()
    with app.app_context():
        gen_bracket(app.db, name="players1")
        register_user(app, bracket_id=1)
        gen_user(app.db, name="user2", email="user2@examplectf.com")

        with login_as_user(app) as client:
            r = client.get("/api/v1/users/me")
            data = r.get_json()["data"]
            assert data["bracket_id"] == 1
            assert data["bracket_name"] == "players1"

            r = client.get("/api/v1/users/3")
            data = r.get_json()["data"]
            assert data["bracket_id"] is None
            assert data["bracket_name"] is None

        with login_as_user(app, name="admin") as client:
            r = client.get("/api/v1/users/2")
            assert r.get_json()["data"]["bracket_name"] == "players1"
    destroy_ctfd(app)


def test_team_bracket_name_in_api():
    """Test that the teams API includes the team's bracket name"""
    app = create_ctfd(user_mode="teams")
    with app.app_context():
        gen_bracket(app.db, name="teams1", type="teams")
        gen_team(app.db, name="team1", email="team1@examplectf.com", bracket_id=1)
        gen_team(app.db, name="team2", email="team2@examplectf.com")
        member = Teams.query.filter_by(id=1).first().members[0]

        with login_as_user(app, name=member.name) as client:
            r = client.get("/api/v1/teams/me")
            data = r.get_json()["data"]
            assert data["bracket_id"] == 1
            assert data["bracket_name"] == "teams1"

            r = client.get("/api/v1/teams/2")
            data = r.get_json()["data"]
            assert data["bracket_id"] is None
            assert data["bracket_name"] is None

        with login_as_user(app, name="admin") as client:
            r = client.get("/api/v1/teams/1")
            assert r.get_json()["data"]["bracket_name"] == "teams1"
    destroy_ctfd(app)


def test_bracket_name_is_read_only():
    """Test that bracket_name can not be changed through the users or teams API"""
    app = create_ctfd()
    with app.app_context():
        gen_bracket(app.db, name="players1")
        register_user(app, bracket_id=1)

        with login_as_user(app) as client:
            r = client.patch("/api/v1/users/me", json={"bracket_name": "evil"})
            assert r.status_code == 200
            assert r.get_json()["data"]["bracket_name"] == "players1"

        with login_as_user(app, name="admin") as client:
            r = client.patch("/api/v1/users/2", json={"bracket_name": "evil"})
            assert r.status_code == 200
            assert r.get_json()["data"]["bracket_name"] == "players1"

        assert Brackets.query.filter_by(id=1).first().name == "players1"
        assert Users.query.filter_by(id=2).first().bracket_id == 1
    destroy_ctfd(app)

    app = create_ctfd(user_mode="teams")
    with app.app_context():
        gen_bracket(app.db, name="teams1", type="teams")
        team = gen_team(app.db, bracket_id=1)
        captain = Users.query.filter_by(id=team.captain_id).first()

        with login_as_user(app, name=captain.name) as client:
            r = client.patch("/api/v1/teams/me", json={"bracket_name": "evil"})
            assert r.status_code == 200
            assert r.get_json()["data"]["bracket_name"] == "teams1"

        with login_as_user(app, name="admin") as client:
            r = client.patch("/api/v1/teams/1", json={"bracket_name": "evil"})
            assert r.status_code == 200
            assert r.get_json()["data"]["bracket_name"] == "teams1"

        assert Brackets.query.filter_by(id=1).first().name == "teams1"
        assert Teams.query.filter_by(id=1).first().bracket_id == 1
    destroy_ctfd(app)
