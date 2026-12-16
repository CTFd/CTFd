from unittest.mock import patch

import CTFd.utils as utils
from CTFd.cache import clear_config
from CTFd.utils import get_config, set_config
from tests.helpers import create_ctfd, destroy_ctfd


def test_get_config_reads_each_key_once_per_request():
    app = create_ctfd()
    with app.app_context():
        with app.test_request_context("/"):
            with patch.object(utils, "_get_config", wraps=utils._get_config) as read:
                for _ in range(5):
                    get_config("user_mode")
                assert read.call_count == 1
    destroy_ctfd(app)


def test_set_config_and_clear_config_are_seen_in_the_same_request():
    app = create_ctfd()
    with app.app_context():
        with app.test_request_context("/"):
            assert get_config("ctf_name") == "CTFd"
            set_config("ctf_name", "Renamed")
            assert get_config("ctf_name") == "Renamed"
            get_config("ctf_name")
            utils.Configs.query.filter_by(key="ctf_name").first().value = "Direct"
            utils.db.session.commit()
            clear_config()
            assert get_config("ctf_name") == "Direct"
    destroy_ctfd(app)
