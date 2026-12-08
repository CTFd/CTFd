#!/usr/bin/env python
# -*- coding: utf-8 -*-

from tests.helpers import (
    create_ctfd,
    destroy_ctfd,
    gen_challenge,
    gen_fail,
    gen_solve,
    gen_user,
    login_as_user,
)


def test_api_statistics_submissions_type_skips_hidden_and_banned():
    """Submission counts by type match the admin statistics page,
    which leaves out hidden and banned accounts"""
    app = create_ctfd()
    with app.app_context():
        chal = gen_challenge(app.db)
        user = gen_user(app.db, name="user", email="user@examplectf.com")
        hidden = gen_user(
            app.db, name="hidden", email="hidden@examplectf.com", hidden=True
        )
        banned = gen_user(
            app.db, name="banned", email="banned@examplectf.com", banned=True
        )
        gen_solve(app.db, user_id=user.id, challenge_id=chal.id)
        gen_fail(app.db, user_id=user.id, challenge_id=chal.id)
        for account in (hidden, banned):
            gen_solve(app.db, user_id=account.id, challenge_id=chal.id)
            gen_fail(app.db, user_id=account.id, challenge_id=chal.id)
            gen_fail(app.db, user_id=account.id, challenge_id=chal.id)

        with login_as_user(app, name="admin", password="password") as admin:
            r = admin.get("/api/v1/statistics/submissions/type")
            assert r.status_code == 200
            assert r.get_json()["data"] == {"correct": 1, "incorrect": 1}
    destroy_ctfd(app)
