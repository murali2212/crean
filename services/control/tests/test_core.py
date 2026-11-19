import hashlib
import hmac
import inspect
import json

import pytest
from fastapi.testclient import TestClient

from control import auth, core, drive, nodes, payments, privacy, rights, s3drive, storage_creds, work
from control.app import create_app
from control.providers.mock import MockProvider

BLENDER_RATE = 6000  # paise per hour


class Clock:
    t = 1_800_000_000.0  # mid-January 2027: real-looking, and clear of month edges

    def __call__(self):
        return self.t


@pytest.fixture
def env():
    clock = Clock()
    a = MockProvider("a", price=1500, latency_ms=18, boot_seconds=6, clock=clock)
    b = MockProvider("b", price=2800, latency_ms=25, boot_seconds=6, clock=clock)
    db = core.connect(":memory:")
    user = core.ensure_user(db, clock.t, "u@test")  # comes with the trial credit
    return db, [a, b], clock, user


def run(db, providers, clock, seconds):
    clock.t += seconds
    core.tick(db, providers, clock.t)


def boot(db, providers, clock, user, app="blender"):
    sid = core.launch(db, providers, clock.t, user, app)
    run(db, providers, clock, 7)  # past boot_seconds -> running, billing starts here
    return sid


# ---- wallet, gate, meter -----------------------------------------------------

def test_launch_gate_refuses_without_credits_and_creates_no_node(env):
    db, providers, clock, _ = env
    broke = core.ensure_user(db, clock.t, "broke@test")
    core.credit(db, clock.t, broke, -core.TRIAL_PAISE, "usage", "drain")
    with pytest.raises(core.GateError) as e:
        core.launch(db, providers, clock.t, broke, "blender")
    assert e.value.status == 402 and e.value.detail["need_paise"] == 1500  # 15 min at Rs 60/h
    assert all(p.list_nodes() == [] for p in providers)


def test_only_available_apps_launch(env):
    db, providers, clock, user = env
    for app, status in (("unreal", 409), ("maya", 409), ("nope", 404)):
        with pytest.raises(core.GateError) as e:
            core.launch(db, providers, clock.t, user, app)
        assert e.value.status == status


def test_meter_charges_only_from_ready_and_by_elapsed_time(env):
    db, providers, clock, user = env
    sid = core.launch(db, providers, clock.t, user, "blender")
    run(db, providers, clock, 3)
    assert core.get_session(db, sid)["state"] == "starting"
    assert core.balance(db, user) == core.TRIAL_PAISE  # booting is free
    run(db, providers, clock, 4)
    assert core.get_session(db, sid)["state"] == "running"
    run(db, providers, clock, 900)
    assert core.get_session(db, sid)["charged_paise"] == BLENDER_RATE // 4
    assert core.balance(db, user) == core.TRIAL_PAISE - BLENDER_RATE // 4


def test_auto_kill_at_zero_never_goes_negative_and_destroys_node(env):
    db, providers, clock, user = env
    sid = boot(db, providers, clock, user)
    run(db, providers, clock, 3 * 3600)  # far more than the trial credit covers
    s = core.get_session(db, sid)
    assert (s["state"], s["stop_reason"]) == ("stopped", "balance")
    assert core.balance(db, user) == 0
    assert s["charged_paise"] == core.TRIAL_PAISE
    run(db, providers, clock, 1)  # the agent saves the app and flushes the drive, then the machine goes
    assert all(p.list_nodes() == [] for p in providers)
    assert core.balance(db, user) == 0


def test_idle_stop_after_20_minutes_but_not_while_gpu_is_busy(env):
    db, providers, clock, user = env
    core.credit(db, clock.t, user, 99900, "topup", "t1")
    sid = boot(db, providers, clock, user)
    machine = providers[0].nodes[core.get_session(db, sid)["node_id"]]["machine"]
    machine.gpu_busy = True  # an export is running
    run(db, providers, clock, 21 * 60)
    assert core.get_session(db, sid)["state"] == "running"
    machine.gpu_busy = False
    run(db, providers, clock, 60)
    s = core.get_session(db, sid)
    assert (s["state"], s["stop_reason"]) == ("stopped", "idle")


def test_session_stops_after_5_minutes_without_the_app_but_not_mid_export(env):
    db, providers, clock, user = env
    core.credit(db, clock.t, user, 99900, "topup", "t1")
    sid = boot(db, providers, clock, user)
    machine = providers[0].nodes[core.get_session(db, sid)["node_id"]]["machine"]
    machine.last_input = clock.t + 10_000  # someone is working, so the idle stop stays out of this test
    run(db, providers, clock, 100)
    core.seen(db, clock.t, user)  # the app checked in
    run(db, providers, clock, 100)
    assert core.get_session(db, sid)["state"] == "running"
    machine.gpu_busy = True
    for _ in range(4):
        run(db, providers, clock, 100)  # app gone for 10 minutes, but an export is running
    assert core.get_session(db, sid)["state"] == "running"
    machine.gpu_busy = False
    run(db, providers, clock, 1)
    s = core.get_session(db, sid)
    assert (s["state"], s["stop_reason"]) == ("stopped", "disconnected")


def test_spending_limit_blocks_launch_and_stops_a_running_session(env):
    db, providers, clock, user = env
    core.credit(db, clock.t, user, 10000, "topup", "enough")  # money is not what stops it
    core.save_settings(db, user, {"spending_limit_paise": 2000})
    sid = boot(db, providers, clock, user)  # needs 1500, limit 2000: allowed
    run(db, providers, clock, 1800)  # 1750 spent, over the limit
    s = core.get_session(db, sid)
    assert (s["state"], s["stop_reason"]) == ("stopped", "limit")
    core.credit(db, clock.t, user, 10000, "topup", "plenty")  # money is not the problem, the limit is
    with pytest.raises(core.GateError) as e:
        core.launch(db, providers, clock.t, user, "blender")
    assert e.value.code == "spending_limit"


def test_settings_reject_unknown_keys_and_wrong_types(env):
    db, _, _, user = env
    for patch in ({"nope": 1}, {"overlay_enabled": "yes"}, {"low_balance_paise": -5}, {"spending_limit_paise": True},
                  {"stream_quality": "ultra"}, {"keep_in_tray": 1}):
        with pytest.raises(core.GateError):
            core.save_settings(db, user, patch)
    saved = core.save_settings(db, user, {"spending_limit_paise": None, "overlay_enabled": True})
    assert saved["overlay_enabled"] is True and core.get_settings(db, user)["overlay_on_top"] is True


def test_settings_from_older_versions_are_dropped(env):
    db, _, _, user = env
    db.execute("INSERT INTO settings(user_id, data) VALUES(?, ?)", (user, '{"ws_show_files": true, "notify_render_done": false}'))
    s = core.get_settings(db, user)
    assert "ws_show_files" not in s and s["notify_render_done"] is False and s["overlay_enabled"] is False


def test_topup_is_idempotent(env):
    db, _, clock, user = env
    assert core.credit(db, clock.t, user, 10000, "topup", "pay_1") is True
    assert core.credit(db, clock.t, user, 10000, "topup", "pay_1") is False  # replayed webhook
    assert core.balance(db, user) == core.TRIAL_PAISE + 10000


def test_one_session_per_user(env):
    db, providers, clock, user = env
    core.launch(db, providers, clock.t, user, "blender")
    with pytest.raises(core.GateError) as e:
        core.launch(db, providers, clock.t, user, "resolve")
    assert e.value.status == 409


def test_broker_picks_cheapest_in_budget_and_falls_back(env):
    db, providers, clock, user = env
    a, b = providers
    far = MockProvider("far", price=100, latency_ms=150, clock=clock)  # cheapest, but out of India
    assert core.pick_provider([far, a, b], "gpu-16") is a
    a.has_capacity = False
    assert core.pick_provider([far, a, b], "gpu-16") is b
    b.has_capacity = False
    with pytest.raises(core.GateError) as e:
        core.launch(db, [far, a, b], clock.t, user, "blender")
    assert e.value.status == 503 and far.list_nodes() == []


def test_orphan_nodes_destroyed_and_interrupted_launch_fails_cleanly(env):
    db, providers, clock, user = env
    a = providers[0]
    a.create_node("no-such-session", "gpu-16")  # a node nobody is paying for
    db.execute(  # the API died after writing the row, before the provider call
        "INSERT INTO sessions(id, user_id, app_id, provider, state, rate_paise_per_hour, created_at) "
        "VALUES('lost', ?, 'blender', 'a', 'starting', 3500, ?)", (user, clock.t))
    run(db, providers, clock, 1)
    assert a.list_nodes() == []
    s = core.get_session(db, "lost")
    assert (s["state"], s["stop_reason"]) == ("failed", "launch_interrupted")
    assert core.balance(db, user) == core.TRIAL_PAISE


def test_machine_failing_to_boot_is_destroyed_and_not_billed(env):
    db, providers, clock, user = env
    sid = core.launch(db, providers, clock.t, user, "blender")
    providers[0].nodes[core.get_session(db, sid)["node_id"]]["failed"] = True
    run(db, providers, clock, 2)
    assert core.get_session(db, sid)["state"] == "failed"
    assert providers[0].list_nodes() == [] and core.balance(db, user) == core.TRIAL_PAISE


def test_node_lost_during_an_outage_is_not_billed_for_the_gap(env):
    db, providers, clock, user = env
    sid = boot(db, providers, clock, user)
    run(db, providers, clock, 60)
    charged = core.get_session(db, sid)["charged_paise"]
    providers[0].nodes.clear()  # the machine vanished while nobody was watching
    run(db, providers, clock, 8 * 3600)
    s = core.get_session(db, sid)
    assert (s["state"], s["stop_reason"], s["charged_paise"]) == ("failed", "node_failed", charged)


# ---- drive -------------------------------------------------------------------

@pytest.mark.parametrize("bad", ["../x", "a/../../x", ".trash/x", "a/.tmp", "C:/Windows", "a\\..\\..\\b", "CON", "nul.txt",
                                 "a/b:stream", "trailing.", "a/ok/..", "x\x00y"])
def test_drive_paths_cannot_leave_the_user_root(tmp_path, bad):
    with pytest.raises(drive.DriveError):
        drive.LocalDrive(tmp_path).resolve(bad)


def test_drive_delete_is_recoverable_and_uploads_never_overwrite(tmp_path):
    d = drive.LocalDrive(tmp_path)
    (tmp_path / "a.txt").write_text("one")
    assert d.unique("a.txt") == "a (2).txt"
    d.trash("a.txt")
    assert d.listdir("") == []
    assert [p.read_text() for p in (tmp_path / ".trash").iterdir()] == ["one"]  # still there
    with pytest.raises(drive.DriveError):
        d.trash("")  # the root itself can never be trashed


# ---- projects and renders ----------------------------------------------------

def test_project_lifecycle_keeps_folder_and_record_in_step(env, tmp_path):
    db, _, clock, user = env
    d = drive.LocalDrive(tmp_path)
    pid = work.create_project(db, d, clock.t, user, "Short Film", "blender")
    assert (tmp_path / "Projects/Short Film/Exports").is_dir()
    with pytest.raises(core.GateError):
        work.create_project(db, d, clock.t, user, "Short Film", "blender")
    with pytest.raises(core.GateError):
        work.create_project(db, d, clock.t, user, "Game", "unreal")  # not available yet
    (tmp_path / "Projects/Short Film/Assets/tex.png").write_bytes(b"12345")
    d.invalidate()
    work.rename_project(db, d, clock.t, user, pid, "Feature")
    copy = work.duplicate_project(db, d, clock.t, user, pid)
    listed = {p["name"]: p for p in work.projects(db, d, user)}
    assert set(listed) == {"Feature", "Feature copy"} and listed["Feature copy"]["size_bytes"] == 5
    assert listed["Feature"]["thumb"] == "Projects/Feature/Assets/tex.png"
    work.delete_project(db, d, clock.t, user, copy)
    assert [p["name"] for p in work.projects(db, d, user)] == ["Feature"]
    assert any("Feature copy" in p.name for p in (tmp_path / ".trash").iterdir())  # soft delete


def test_render_job_charges_per_frame_and_fails_cleanly_when_credits_run_out(env, tmp_path):
    db, _, clock, user = env
    pid = work.create_project(db, drive.LocalDrive(tmp_path), clock.t, user, "Shot", "blender")
    with pytest.raises(core.GateError) as e:  # 100 frames = Rs 80, trial is Rs 25
        work.submit_render(db, clock.t, user, pid, "final", 1, 100)
    assert e.value.detail["need_paise"] == 8000
    rid = work.submit_render(db, clock.t, user, pid, "preview", 1, 25)  # Rs 20
    core.credit(db, clock.t, user, -1700, "usage", "spent-elsewhere")  # only Rs 8 left = 10 frames

    def step(seconds):
        clock.t += seconds
        work.tick_renders(db, clock.t, simulate=True)
        return work.get_render(db, user, rid)

    assert step(0)["state"] == "preparing"
    assert step(5)["state"] == "rendering"
    r = step(60)
    assert (r["state"], r["error"], r["frames_done"]) == ("failed", "out_of_credits", 10)
    assert core.balance(db, user) == 0
    with pytest.raises(core.GateError):
        work.retry_render(db, clock.t, user, rid)  # still no credits
    core.credit(db, clock.t, user, 10000, "topup", "more")
    work.retry_render(db, clock.t, user, rid)
    step(0), step(5)
    r = step(60)
    assert (r["state"], r["frames_done"], r["charged_paise"]) == ("completed", 25, 2000)  # kept frames, charged once


def test_render_waits_without_a_backend_and_can_be_cancelled(env, tmp_path):
    db, _, clock, user = env
    pid = work.create_project(db, drive.LocalDrive(tmp_path), clock.t, user, "Shot", "blender")
    rid = work.submit_render(db, clock.t, user, pid, "a", 1, 10)
    work.tick_renders(db, clock.t + 100, simulate=False)
    assert work.get_render(db, user, rid)["state"] == "queued"  # nothing pretends to render
    work.cancel_render(db, clock.t, user, rid)
    assert work.get_render(db, user, rid)["state"] == "cancelled" and core.balance(db, user) == core.TRIAL_PAISE


# ---- HTTP --------------------------------------------------------------------

@pytest.fixture(params=["local", "s3"])
def api(request, tmp_path, monkeypatch):
    """Every HTTP test runs twice: files on local disk, and files in a (simulated) S3 bucket."""
    if request.param == "local":
        yield TestClient(create_app(env="dev", db_path=":memory:", tick_seconds=0, storage=tmp_path))
        return
    from moto import mock_aws
    for k, v in {"AWS_ACCESS_KEY_ID": "test", "AWS_SECRET_ACCESS_KEY": "test", "AWS_DEFAULT_REGION": "ap-south-1"}.items():
        monkeypatch.setenv(k, v)
    with mock_aws():
        s3 = s3drive.client()
        s3.create_bucket(Bucket="files", CreateBucketConfiguration={"LocationConstraint": "ap-south-1"})
        app = create_app(env="dev", db_path=":memory:", tick_seconds=0,
                         storage=lambda uid: s3drive.S3Drive(s3, "files", f"drive/{uid}/"))
        yield TestClient(app, follow_redirects=False)


def test_api_session_and_topup_rules(api):
    assert api.post("/wallet/topup", json={"amount_paise": 12345, "idem_key": "abcdefgh"}).status_code == 422
    assert api.post("/wallet/topup", json={"amount_paise": 6_000_000, "idem_key": "abcdefgh"}).status_code == 422
    assert api.post("/wallet/topup", json={"amount_paise": 25000, "idem_key": "abcdefgh"}).json()["applied"] is True
    r = api.post("/sessions", json={"app_id": "blender"})
    assert r.status_code == 201 and r.json()["state"] == "starting"
    assert api.post("/sessions", json={"app_id": "resolve"}).status_code == 409
    assert api.post(f"/sessions/{r.json()['id']}/stop").json()["stop_reason"] == "user"
    assert api.post("/sessions/nope/stop").status_code == 404
    state = api.get("/state").json()
    assert state["me"]["balance_paise"] == 27500 and state["session"]["state"] == "stopped"


def test_api_drive_upload_download_move_delete(api):
    pid = api.post("/projects", json={"name": "Film", "app_id": "blender"}).json()["id"]
    up = api.put("/drive/file", params={"path": "Projects/Film/Assets/note.html"}, content=b"<script>1</script>")
    assert up.status_code == 201 and up.json()["size"] == 18 and len(up.json()["sha256"]) == 64
    again = api.put("/drive/file", params={"path": "Projects/Film/Assets/note.html"}, content=b"x")
    assert again.json()["name"] == "note (2).html"  # never overwrites
    assert api.put("/drive/file", params={"path": "../escape.txt"}, content=b"x").status_code == 400
    inline = api.get("/drive/file", params={"path": "Projects/Film/Assets/note.html", "inline": True})
    if inline.status_code == 307:  # S3: a short-lived signed link that forces the same safe content type
        assert "response-content-type=text%2Fplain" in inline.headers["location"]
    else:
        assert inline.headers["content-type"].startswith("text/plain") and inline.headers["content-security-policy"] == "sandbox"
    assert api.get("/activity", params={"project_id": pid}).json()[0]["event"] == "file_uploaded"
    assert api.post("/drive/move", json={"src": "Projects/Film", "dst": "Elsewhere"}).status_code == 409  # via My Projects only
    assert api.post("/drive/delete", json={"path": "Projects"}).status_code == 409
    assert api.post("/drive/move", json={"src": "Projects/Film/Assets/note.html", "dst": "Projects/Film/Exports/n.html"}).status_code == 200
    assert api.post("/drive/delete", json={"path": "Projects/Film/Exports/n.html"}).status_code == 200
    storage = api.get("/state").json()["storage"]
    assert storage["used_bytes"] == 1 and storage["trash_bytes"] == 18


def test_everything_touching_the_db_runs_on_the_event_loop(api):
    # A sync endpoint or dependency runs in a worker thread and corrupts the shared SQLite connection.
    for route in api.app.routes:
        if hasattr(route, "dependant"):
            calls = [route.dependant.call] + [d.call for d in route.dependant.dependencies]
            assert all(inspect.iscoroutinefunction(c) for c in calls), route.path


def test_delete_can_be_undone_for_files_and_projects(api):
    pid = api.post("/projects", json={"name": "Film", "app_id": "blender"}).json()["id"]
    api.put("/drive/file", params={"path": "notes.txt"}, content=b"hello")
    undo = api.post("/drive/delete", json={"path": "notes.txt"}).json()["undo"]
    api.put("/drive/file", params={"path": "notes.txt"}, content=b"new")  # the name is taken again meanwhile
    assert api.post("/drive/restore", json={"entry": undo}).json()["name"] == "notes (2).txt"
    assert api.post("/drive/restore", json={"entry": undo}).status_code == 404  # only once
    assert api.post("/drive/restore", json={"entry": "../../etc"}).status_code in (400, 404)

    assert api.post(f"/projects/{pid}/delete").status_code == 200
    assert api.get("/state").json()["projects"] == []
    assert api.post(f"/projects/{pid}/restore").status_code == 200
    assert [p["name"] for p in api.get("/state").json()["projects"]] == ["Film"]
    assert api.get("/drive", params={"path": "Projects/Film"}).status_code == 200

    api.post(f"/projects/{pid}/delete")
    api.post("/drive/empty-trash")
    assert api.post(f"/projects/{pid}/restore").status_code == 404  # gone for good after emptying


def test_new_settings_and_idle_readout(env):
    db, providers, clock, user = env
    s = core.save_settings(db, user, {"stream_quality": "sharp", "keep_in_tray": False})
    assert (s["stream_quality"], s["keep_in_tray"]) == ("sharp", False)
    sid = boot(db, providers, clock, user)
    run(db, providers, clock, 60)
    assert 60 <= core.view(db, providers, core.get_session(db, sid))["idle_seconds"] < 70


def test_upload_speed_test_counts_bytes_and_caps_size(api):
    assert api.post("/speedtest", content=b"x" * 1000).json() == {"received": 1000}
    assert api.post("/speedtest", content=b"x" * 2_000_001).status_code == 413


def test_prod_refuses_to_start_without_a_real_provider_and_hides_dev_routes(tmp_path):
    with pytest.raises(RuntimeError):
        create_app(env="prod", db_path=":memory:", storage=tmp_path)
    signin = auth.MockAuth()
    prod = TestClient(create_app(env="prod", db_path=":memory:", providers=[MockProvider("m", 1500, 18)], tick_seconds=0, storage=tmp_path,
                                 payments_provider=payments.MockPayments("http://test"), auth_provider=signin))
    assert prod.get("/state").status_code == 401
    assert prod.post("/wallet/topup", json={"amount_paise": 10000, "idem_key": "abcdefgh"}).status_code == 401
    core.ensure_user(prod.app.state.db, 0, "a@test.in")  # accounts exist only after sign-up
    token = signin._tokens("a@test.in")["access_token"]
    assert prod.get("/state", headers={"authorization": f"Bearer {token}"}).status_code == 200
    assert prod.post("/wallet/topup", json={"amount_paise": 10000, "idem_key": "abcdefgh"}, headers={"authorization": f"Bearer {token}"}).status_code == 404


def test_big_uploads_stream_in_parts_and_projects_survive_rename_copy_delete(api):
    pid = api.post("/projects", json={"name": "Film", "app_id": "blender"}).json()["id"]
    big = b"x" * (40 * 1024**2)  # three S3 parts
    up = api.put("/drive/file", params={"path": "Projects/Film/Videos/clip.mp4"}, content=big)
    assert up.status_code == 201 and up.json()["size"] == len(big)
    assert api.post(f"/projects/{pid}/rename", json={"name": "Feature"}).status_code == 200
    copy = api.post(f"/projects/{pid}/duplicate").json()["id"]
    names = {e["name"] for e in api.get("/drive", params={"path": "Projects"}).json()}
    assert names == {"Feature", "Feature copy"}
    assert {e["name"] for e in api.get("/drive", params={"path": "Projects/Feature copy"}).json()} >= {"Videos", "Exports"}
    api.post(f"/projects/{copy}/delete")
    assert api.post(f"/projects/{copy}/restore").status_code == 200
    assert api.get("/state").json()["storage"]["used_bytes"] == 2 * len(big)
    assert api.post("/drive/folder", json={"path": "Empty"}).status_code == 201
    assert any(e["name"] == "Empty" and e["is_dir"] for e in api.get("/drive").json())  # empty folders persist


# ---- node agent: health gate, lease, save-and-stop, pairing ---------------------------------

def test_machine_failing_the_health_gate_is_replaced_on_another_provider(env):
    db, providers, clock, user = env
    a, b = providers
    a.bad_gpu = True  # provider a hands out a smaller GPU than ordered
    sid = core.launch(db, providers, clock.t, user, "blender")
    assert core.get_session(db, sid)["provider"] == "a"
    run(db, providers, clock, 7)  # a's machine reports its health: 8 GB instead of 16
    s = core.get_session(db, sid)
    assert (s["state"], s["provider"], s["attempts"]) == ("starting", "b", 2)
    assert a.list_nodes() == [] and nodes.scores(db)["a"] < 1
    run(db, providers, clock, 7)
    assert core.get_session(db, sid)["state"] == "running"
    assert core.balance(db, user) == core.TRIAL_PAISE  # the failed machine cost nothing


def test_health_gate_gives_up_after_two_machines(env):
    db, providers, clock, user = env
    for p in providers:
        p.bad_gpu = True
    sid = core.launch(db, providers, clock.t, user, "blender")
    run(db, providers, clock, 7)
    run(db, providers, clock, 7)
    s = core.get_session(db, sid)
    assert (s["state"], s["stop_reason"]) == ("failed", "health_gate")
    assert all(p.list_nodes() == [] for p in providers) and core.balance(db, user) == core.TRIAL_PAISE


def test_low_scoring_provider_is_skipped_while_others_can_take_the_launch(env):
    db, providers, clock, _ = env
    a, b = providers
    for _ in range(3):
        nodes.penalize(db, clock.t, "a")  # cheaper, but its machines kept failing
    assert core.pick_provider(providers, "gpu-16", nodes.scores(db)) is b
    b.has_capacity = False
    assert core.pick_provider(providers, "gpu-16", nodes.scores(db)) is a  # still better than nothing


def test_health_check_rules():
    good = {"vram_gb": 16, "driver_version": "551.86", "encoder_ok": True, "display_ok": True, "disk_free_gb": 200, "net_mbps": 900}
    assert nodes.check_health(good, "gpu-16") == []
    assert len(nodes.check_health({**good, "vram_gb": 8, "encoder_ok": False, "driver_version": "470.1"}, "gpu-16")) == 3
    assert nodes.check_health({**good, "disk_free_gb": 10, "net_mbps": 50, "display_ok": False}, "gpu-16") != []


def test_stop_saves_the_app_and_flushes_the_drive_before_the_machine_goes(env):
    db, providers, clock, user = env
    sid = boot(db, providers, clock, user)
    node_id = core.get_session(db, sid)["node_id"]
    machine = providers[0].nodes[node_id]["machine"]
    core.stop(db, providers, clock.t, core.get_session(db, sid), "user")
    assert core.get_session(db, sid)["state"] == "stopped" and providers[0].list_nodes() != []  # still saving
    run(db, providers, clock, 1)
    assert (machine.saves, machine.flushes) == (1, 1) and providers[0].list_nodes() == []


def test_machine_that_never_saves_is_destroyed_after_the_timeout(env):
    db, providers, clock, user = env
    sid = boot(db, providers, clock, user)
    providers[0].nodes[core.get_session(db, sid)["node_id"]]["machine"].off = True  # agent hung
    core.stop(db, providers, clock.t, core.get_session(db, sid), "user")
    run(db, providers, clock, 60)
    assert providers[0].list_nodes() != []
    run(db, providers, clock, nodes.SAVE_TIMEOUT_S)
    assert providers[0].list_nodes() == []


def test_silent_agent_ends_the_session_as_lost(env):
    db, providers, clock, user = env
    core.credit(db, clock.t, user, 99900, "topup", "t1")
    sid = boot(db, providers, clock, user)
    providers[0].nodes[core.get_session(db, sid)["node_id"]]["machine"].off = True  # lease ran out on the machine
    run(db, providers, clock, 60)
    assert core.get_session(db, sid)["state"] == "running"
    run(db, providers, clock, nodes.LEASE_S)
    s = core.get_session(db, sid)
    assert (s["state"], s["stop_reason"]) == ("failed", "node_lost") and providers[0].list_nodes() == []


def test_quitting_the_app_from_its_own_menu_saves_and_stops(env):
    db, providers, clock, user = env
    sid = boot(db, providers, clock, user)
    providers[0].nodes[core.get_session(db, sid)["node_id"]]["machine"].app_quit = True
    run(db, providers, clock, 10)
    s = core.get_session(db, sid)
    assert (s["state"], s["stop_reason"]) == ("stopped", "app_closed")


def test_unknown_agent_token_is_refused(env):
    db, _, clock, _ = env
    with pytest.raises(nodes.AgentAuthError):
        nodes.agent_report(db, clock.t, "forged", {"step": "ready"}, core.simulated_drive)


def test_connection_broker_opens_ports_to_the_user_ip_and_hands_the_pin_once(env):
    db, providers, clock, user = env
    sid = boot(db, providers, clock, user)
    node_id = core.get_session(db, sid)["node_id"]
    first = core.stream_connect(db, providers, clock.t, user, sid, "203.0.113.7")
    assert first["pair_pin"] and len(first["pair_pin"]) == 4 and providers[0].allowed_ips[node_id] == "203.0.113.7"
    run(db, providers, clock, 10)  # the agent loads the PIN into the stream host
    assert providers[0].nodes[node_id]["machine"].pins == [first["pair_pin"]]
    again = core.stream_connect(db, providers, clock.t, user, sid, "198.51.100.2")  # moved networks
    assert again["pair_pin"] is None and providers[0].allowed_ips[node_id] == "198.51.100.2"
    other = core.ensure_user(db, clock.t, "other@test")
    with pytest.raises(core.GateError):
        core.stream_connect(db, providers, clock.t, other, sid, "203.0.113.9")


# ---- payments, sign-in, agent endpoint, storage keys, AWS machines ----------------------------

@pytest.fixture
def plain(tmp_path):
    pay = payments.MockPayments("http://test")
    return TestClient(create_app(env="dev", db_path=":memory:", tick_seconds=0, storage=tmp_path, payments_provider=pay), follow_redirects=False), pay


def test_checkout_credits_once_only_from_a_verified_event(plain):
    api, pay = plain
    start = api.get("/state").json()["me"]["balance_paise"]
    c = api.post("/wallet/checkout", json={"amount_paise": 25000}).json()
    assert c["checkout_url"].endswith(c["id"]) and api.get(f"/wallet/checkout/{c['id']}").json()["status"] == "created"
    forged = pay.paid_event(c["id"], 25000)
    assert api.post("/pay/mock/webhook", content=forged, headers={"x-signature": "0" * 64}).status_code == 400
    assert api.get("/state").json()["me"]["balance_paise"] == start
    body = pay.paid_event(c["id"], 25000)
    for _ in range(2):  # the provider retries the same event
        assert api.post("/pay/mock/webhook", content=body, headers={"x-signature": pay.sign(body)}).status_code == 200
    assert api.get("/state").json()["me"]["balance_paise"] == start + 25000
    cheat = pay.paid_event(c["id"], 99900)  # validly signed but for a different amount than the checkout
    api.post("/pay/mock/webhook", content=cheat, headers={"x-signature": pay.sign(cheat)})
    assert api.get("/state").json()["me"]["balance_paise"] == start + 25000
    assert api.get(f"/wallet/checkout/{c['id']}").json()["status"] == "paid"


def test_mock_checkout_page_pays_through_the_signed_path(plain):
    api, _ = plain
    c = api.post("/wallet/checkout", json={"amount_paise": 10000}).json()
    assert "Pay with UPI" in api.get(f"/pay/mock/{c['id']}").text
    assert api.post(f"/pay/mock/{c['id']}/pay").status_code == 303
    assert api.get(f"/wallet/checkout/{c['id']}").json()["status"] == "paid"
    assert api.post("/wallet/checkout", json={"amount_paise": 123}).status_code == 422


def test_razorpay_webhook_signature_and_event_shape():
    rp = payments.RazorpayPayments("key", "secret", "whsec")
    body = json.dumps({"event": "payment_link.paid", "payload": {"payment_link": {"entity": {"reference_id": "pay_1"}},
                                                                 "payment": {"entity": {"id": "pay_RZP1", "amount": 25000, "status": "captured"}}}}).encode()
    sig = hmac.new(b"whsec", body, hashlib.sha256).hexdigest()
    assert rp.parse_webhook(body, sig) == {"ref": "pay_1", "payment_id": "pay_RZP1", "amount_paise": 25000}
    with pytest.raises(payments.InvalidSignature):
        rp.parse_webhook(body, "bad")


def test_mock_sign_in_flow(tmp_path, caplog):
    signin = auth.MockAuth()
    api = TestClient(create_app(env="dev", db_path=":memory:", tick_seconds=0, storage=tmp_path, auth_provider=signin))
    assert api.get("/state").status_code == 401
    assert api.post("/auth/code", json={"email": "not-an-email"}).status_code == 422
    assert api.post("/auth/code", json={"email": "Asha@Studio.in"}).status_code == 200
    code = signin.codes["asha@studio.in"][0]
    assert api.post("/auth/verify", json={"email": "asha@studio.in", "code": "000000" if code != "000000" else "111111", "consent": True, "adult": True}).status_code == 401
    assert api.post("/auth/verify", json={"email": "asha@studio.in", "code": code}).status_code == 422  # no consent, no account
    tokens = api.post("/auth/verify", json={"email": "asha@studio.in", "code": code, "consent": True, "adult": True, "policy_version": "2026-11-19"}).json()
    me = api.get("/state", headers={"authorization": f"Bearer {tokens['access_token']}"}).json()["me"]
    assert me["email"] == "asha@studio.in"
    again = api.post("/auth/refresh", json={"refresh_token": tokens["refresh_token"]}).json()
    assert api.post("/auth/refresh", json={"refresh_token": tokens["refresh_token"]}).status_code == 401  # used once
    assert api.get("/state", headers={"authorization": f"Bearer {again['access_token']}"}).status_code == 200


def test_agent_endpoint_needs_its_token(plain):
    api, _ = plain
    assert api.post("/agent/report", json={"step": "ready"}).status_code == 401
    assert api.post("/agent/report", json={"step": "ready"}, headers={"authorization": "Bearer nope"}).status_code == 401


def test_launch_open_in_cloud_needs_an_existing_drive_file(plain):
    api, _ = plain
    api.put("/drive/file", params={"path": "shot.blend"}, content=b"x")
    assert api.post("/sessions", json={"app_id": "blender", "open_path": "missing.blend"}).status_code == 404
    assert api.post("/sessions", json={"app_id": "blender", "open_path": "../x.blend"}).status_code == 400
    assert api.post("/sessions", json={"app_id": "blender", "open_path": "shot.blend"}).status_code == 201


def test_storage_keys_are_scoped_to_one_user(monkeypatch):
    from moto import mock_aws
    for k, v in {"AWS_ACCESS_KEY_ID": "test", "AWS_SECRET_ACCESS_KEY": "test", "AWS_DEFAULT_REGION": "ap-south-1"}.items():
        monkeypatch.setenv(k, v)
    with mock_aws():
        issuer = storage_creds.S3StsCreds("files", "drive/", "ap-south-1")
        c = issuer.issue("user1")
        assert (c["kind"], c["prefix"]) == ("s3", "drive/user1/") and c["session_token"]
        policy = json.loads(issuer.policy("drive/user1/"))
        resources = json.dumps(policy)
        assert "drive/user1/*" in resources and "user2" not in resources


def test_aws_machines_get_their_own_closed_firewall_until_the_broker_opens_it(monkeypatch):
    from moto import mock_aws
    from control.providers.aws import AwsProvider
    for k, v in {"AWS_ACCESS_KEY_ID": "test", "AWS_SECRET_ACCESS_KEY": "test", "AWS_DEFAULT_REGION": "ap-south-1"}.items():
        monkeypatch.setenv(k, v)
    with mock_aws():
        import boto3
        ec2 = boto3.client("ec2", region_name="ap-south-1")
        ami = ec2.describe_images(Owners=["amazon"])["Images"][0]["ImageId"]
        p = AwsProvider("ap-south-1", ami, "https://control.test", ec2=ec2)
        node = p.create_node("sess1", "gpu-16", {"token": "t", "session_id": "sess1"})
        assert p.list_nodes() == [{"id": node, "name": "sess1"}] and p.status(node)["state"] in ("provisioning", "running")
        sg = ec2.describe_instances(InstanceIds=[node])["Reservations"][0]["Instances"][0]["SecurityGroups"][0]["GroupId"]
        assert ec2.describe_security_groups(GroupIds=[sg])["SecurityGroups"][0]["IpPermissions"] == []
        p.allow_stream(node, "203.0.113.7")
        p.allow_stream(node, "198.51.100.2")  # the user moved: only the new address stays open
        cidrs = {r["CidrIp"] for perm in ec2.describe_security_groups(GroupIds=[sg])["SecurityGroups"][0]["IpPermissions"] for r in perm["IpRanges"]}
        assert cidrs == {"198.51.100.2/32"}
        p.destroy_node(node)
        assert p.list_nodes() == [] and p.status(node)["state"] == "gone"


# ---- DPDP Act: access control, consent, erasure, breach notices -------------------------------

@pytest.fixture
def two(tmp_path, monkeypatch):
    signin, notifier = auth.MockAuth(), privacy.LogNotifier()
    monkeypatch.setenv("CONTROL_ADMIN_TOKEN", "admin-secret")
    monkeypatch.setenv("CONTROL_REPORTS", str(tmp_path / "reports"))
    app = create_app(env="dev", db_path=":memory:", tick_seconds=0, storage=tmp_path / "files", auth_provider=signin,
                     providers=[MockProvider("m", price=1500, latency_ms=18, boot_seconds=0)],
                     payments_provider=payments.MockPayments("http://test"), notifier=notifier)
    api = TestClient(app, follow_redirects=False)

    def login(email):
        api.post("/auth/code", json={"email": email})
        tokens = api.post("/auth/verify", json={"email": email, "code": signin.codes[email][0], "consent": True, "adult": True}).json()
        return {"authorization": f"Bearer {tokens['access_token']}"}

    return api, login, notifier, tmp_path


def test_one_user_can_never_reach_another_users_data(two):
    api, login, _, _ = two
    a, b = login("a@test.in"), login("b@test.in")
    pid = api.post("/projects", json={"name": "Secret", "app_id": "blender"}, headers=a).json()["id"]
    api.put("/drive/file", params={"path": "Projects/Secret/Assets/plan.txt"}, content=b"private", headers=a)
    sid = api.post("/sessions", json={"app_id": "blender", "project_id": pid}, headers=a).json()["id"]
    pay = api.post("/wallet/checkout", json={"amount_paise": 10000}, headers=a).json()["id"]
    rid = api.post("/renders", json={"project_id": pid, "name": "r", "frame_start": 1, "frame_end": 2}, headers=a).json()["id"]
    api.app.state.tick()  # A's machine is up: the session is running, so a leak would show
    assert api.get("/state", headers=a).json()["session"]["state"] == "running"
    attempts = [
        ("get", "/drive/file", {"path": "Projects/Secret/Assets/plan.txt"}, None),
        ("post", f"/sessions/{sid}/stop", None, {}),
        ("get", f"/sessions/{sid}/connect", None, None),
        ("get", f"/wallet/checkout/{pay}", None, None),
        ("post", f"/projects/{pid}/rename", None, {"name": "Mine"}),
        ("post", f"/projects/{pid}/delete", None, {}),
        ("post", f"/projects/{pid}/duplicate", None, {}),
        ("post", "/sessions", None, {"app_id": "blender", "project_id": pid}),
        ("post", f"/renders/{rid}/cancel", None, {}),
        ("get", "/activity", {"project_id": pid}, None),
    ]
    for method, path, params, body in attempts:
        r = getattr(api, method)(path, params=params, headers=b, **({"json": body} if body is not None else {}))
        assert r.status_code == 404 or (r.status_code == 200 and r.json() == []), (path, r.status_code, r.text)
    state = api.get("/state", headers=b).json()
    assert state["projects"] == [] and state["renders"] == [] and state["session"] is None
    assert api.get("/drive", headers=b).json() == [] and api.get("/drive/search", params={"q": "plan"}, headers=b).json() == []
    assert api.get("/state", headers=a).json()["session"]["state"] == "running"  # A's session untouched by B's attempts


def test_delete_my_account_erases_everything_and_old_tokens_stop_working(two):
    api, login, _, tmp_path = two
    a = login("a@test.in")
    pid = api.post("/projects", json={"name": "Film", "app_id": "blender"}, headers=a).json()["id"]
    api.put("/drive/file", params={"path": "Projects/Film/Assets/shot.mov"}, content=b"footage", headers=a)
    api.post("/drive/delete", json={"path": "Projects/Film/Assets/shot.mov"}, headers=a)  # in the trash: must go too
    api.post("/sessions", json={"app_id": "blender", "project_id": pid}, headers=a)
    assert api.post("/account/delete", json={"confirm": "delete"}, headers=a).status_code == 422
    assert api.post("/account/delete", json={"confirm": "DELETE"}, headers=a).json()["ok"] is True
    assert api.get("/state", headers=a).status_code == 401  # the old token is dead
    db = api.app.state.db
    user = db.execute("SELECT * FROM users WHERE deleted_at IS NOT NULL").fetchone()
    assert "a@test.in" not in user["email"] and user["consented_at"] is None
    for table in ("projects", "renders", "trash", "settings", "audit_log", "notices"):
        assert db.execute(f"SELECT COUNT(*) FROM {table} WHERE user_id=?", (user["id"],)).fetchone()[0] == 0, table
    assert db.execute("SELECT COUNT(*) FROM sessions WHERE user_id=? AND state IN ('starting', 'running')", (user["id"],)).fetchone()[0] == 0
    assert not (tmp_path / "files" / user["id"]).exists()  # every file, trash included
    dump = "\n".join(str(tuple(r)) for t in ("users", "sessions", "ledger", "payments", "nodes") for r in db.execute(f"SELECT * FROM {t}"))
    assert "a@test.in" not in dump and "Film" not in dump
    db.execute("UPDATE erasures SET at=at-5")  # time passes: a sign-up after the erasure, not a token from before it
    fresh = login("a@test.in")  # signing up again starts a new, empty account
    assert api.get("/state", headers=fresh).json()["projects"] == []


def test_breach_notice_reaches_affected_users_and_prepares_the_board_report(two):
    api, login, notifier, tmp_path = two
    a, b = login("a@test.in"), login("b@test.in")
    a_id = api.app.state.db.execute("SELECT id FROM users WHERE email='a@test.in'").fetchone()[0]
    body = {"description": "A misconfigured storage bucket allowed listing of file names.", "data_affected": "File names only",
            "measures": "The bucket was closed within an hour. No action needed from you.", "contact": "privacy@example.in", "user_ids": [a_id]}
    assert api.post("/admin/breach", json=body).status_code == 404  # operators only
    assert api.post("/admin/breach", json={}).status_code == 404  # not even a validation error gives it away
    assert api.post("/admin/breach", json=body, headers={"x-admin-token": "wrong"}).status_code == 404
    r = api.post("/admin/breach", json=body, headers={"x-admin-token": "admin-secret"}).json()
    assert r["users_notified"] == 1 and len(notifier.sent) == 1
    report = open(r["board_report"], encoding="utf-8").read()
    assert "Data Protection Board" in report and "72 hours" in report and "File names only" in report
    notes = api.get("/state", headers=a).json()["notices"]
    assert notes[0]["kind"] == "breach" and api.get("/state", headers=b).json()["notices"] == []
    api.post(f"/notices/{notes[0]['id']}/read", headers=b)  # someone else cannot mark it read
    assert api.get("/state", headers=a).json()["notices"] != []
    api.post(f"/notices/{notes[0]['id']}/read", headers=a)
    assert api.get("/state", headers=a).json()["notices"] == []


def test_access_logs_drop_query_strings():
    import logging as lg
    from control.app import StripQuery
    rec = lg.LogRecord("uvicorn.access", lg.INFO, "", 0, '%s - "%s %s HTTP/%s" %d', ("1.2.3.4", "GET", "/drive/file?path=a&token=SECRET", "1.1", 200), None)
    StripQuery().filter(rec)
    assert "SECRET" not in rec.getMessage() and "/drive/file" in rec.getMessage()


def test_mock_sign_in_log_masks_the_email(caplog):
    signin = auth.MockAuth()
    with caplog.at_level("WARNING"):
        signin.send_code("asha@studio.in")
    assert "asha@studio.in" not in caplog.text and "a***@studio.in" in caplog.text


# ---- DPDP Act rights: age, consent per purpose, access, correction, nominee, complaints, inactivity --

def signup(api, signin, email, **extra):
    api.post("/auth/code", json={"email": email})
    return api.post("/auth/verify", json={"email": email, "code": signin.codes[email][0], "consent": True, **extra})


@pytest.fixture
def rights_api(tmp_path, monkeypatch):
    signin, notifier = auth.MockAuth(), privacy.LogNotifier()
    monkeypatch.setenv("CONTROL_ADMIN_TOKEN", "admin-secret")
    app = create_app(env="dev", db_path=":memory:", tick_seconds=0, storage=tmp_path / "files", auth_provider=signin, notifier=notifier,
                     providers=[MockProvider("m", price=1500, latency_ms=18, boot_seconds=0)], payments_provider=payments.MockPayments("http://t"))
    api = TestClient(app, follow_redirects=False)
    r = signup(api, signin, "asha@studio.in", adult=True)
    return api, signin, notifier, {"authorization": f"Bearer {r.json()['access_token']}"}


def test_minors_cannot_sign_up_and_no_account_is_created(tmp_path):
    signin = auth.MockAuth()
    api = TestClient(create_app(env="dev", db_path=":memory:", tick_seconds=0, storage=tmp_path, auth_provider=signin))
    assert signup(api, signin, "kid@school.in").status_code == 422
    assert api.app.state.db.execute("SELECT COUNT(*) FROM users WHERE email='kid@school.in'").fetchone()[0] == 0
    stray = signin._tokens("kid@school.in")["access_token"]  # a valid token alone never creates an account
    assert api.get("/state", headers={"authorization": f"Bearer {stray}"}).status_code == 401


def test_optional_purposes_are_off_unless_chosen_and_withdrawn_as_easily(rights_api):
    api, _, _, h = rights_api
    p = api.get("/privacy", headers=h).json()
    assert p["consents"] == {"service": True, "marketing_email": False, "product_analytics": False}
    assert api.post("/privacy/consents", json={"purpose": "marketing_email", "granted": True}, headers=h).json()["marketing_email"] is True
    assert api.post("/privacy/consents", json={"purpose": "marketing_email", "granted": False}, headers=h).json()["marketing_email"] is False
    assert api.post("/privacy/consents", json={"purpose": "service", "granted": False}, headers=h).json()["error"] == "withdraw_by_deleting_account"
    log = api.app.state.db.execute("SELECT purpose, granted FROM consent_log ORDER BY id").fetchall()
    assert [tuple(r) for r in log][-2:] == [("marketing_email", 1), ("marketing_email", 0)]  # every change kept


def test_download_my_data_covers_everything_held_and_who_processes_it(rights_api):
    api, _, _, h = rights_api
    api.put("/drive/file", params={"path": "notes.txt"}, content=b"hello", headers=h)
    api.post("/projects", json={"name": "Film", "app_id": "blender"}, headers=h)
    r = api.get("/privacy/export", headers=h)
    assert "attachment" in r.headers["content-disposition"]
    d = r.json()
    assert d["profile"]["email"] == "asha@studio.in" and d["profile"]["adult_confirmed_at"]
    assert [f["path"] for f in d["files"]] and d["projects"][0]["name"] == "Film"
    assert d["processors"] and d["stored_in"].startswith("India") and d["consents"]["history"]


def test_user_can_correct_name_and_email(rights_api):
    api, signin, _, h = rights_api
    assert api.post("/privacy/profile", json={"display_name": "  Asha   R  "}, headers=h).status_code == 200
    assert api.get("/state", headers=h).json()["me"]["name"] == "Asha R"
    api.post("/auth/code", json={"email": "asha.r@studio.in"})
    assert api.post("/privacy/email", json={"email": "asha.r@studio.in", "code": "0000000"}, headers=h).status_code == 401
    tokens = api.post("/privacy/email", json={"email": "asha.r@studio.in", "code": signin.codes["asha.r@studio.in"][0]}, headers=h).json()
    me = api.get("/state", headers={"authorization": f"Bearer {tokens['access_token']}"}).json()["me"]
    assert me["email"] == "asha.r@studio.in" and me["name"] == "Asha R"  # same account, corrected address


def test_nominee_can_be_set_changed_and_removed(rights_api):
    api, _, _, h = rights_api
    assert api.post("/privacy/nominee", json={"name": "Ravi", "email": "Ravi@x.in", "relation": "Brother"}, headers=h).json()["email"] == "ravi@x.in"
    api.post("/privacy/nominee", json={"name": "Ravi K", "email": "ravi@x.in", "relation": "Brother"}, headers=h)
    assert api.get("/privacy/nominee", headers=h).json()["name"] == "Ravi K"
    api.post("/privacy/nominee/remove", headers=h)
    assert api.get("/privacy/nominee", headers=h).json() is None


def test_complaint_gets_a_ticket_a_deadline_and_an_answer(rights_api):
    api, _, notifier, h = rights_api
    r = api.post("/privacy/complaints", json={"topic": "Data I did not expect", "message": "Why is my IP address used?"}, headers=h).json()
    assert r["id"].startswith("PG-") and r["due_days"] == rights.GRIEVANCE_DAYS
    mine = api.get("/privacy", headers=h).json()["complaints"][0]
    assert mine["status"] == "open" and mine["due_at"] - mine["created_at"] == rights.GRIEVANCE_DAYS * 86400
    assert api.get("/admin/complaints").status_code == 404
    assert [c["id"] for c in api.get("/admin/complaints", headers={"x-admin-token": "admin-secret"}).json()] == [r["id"]]
    api.post(f"/admin/complaints/{r['id']}/answer", json={"answer": "Only to open the stream to your PC."}, headers={"x-admin-token": "admin-secret"})
    assert api.get("/privacy", headers=h).json()["complaints"][0]["status"] == "answered" and notifier.sent


def test_inactive_accounts_are_warned_48_hours_ahead_then_erased(tmp_path):
    db = core.connect(":memory:")
    notifier = privacy.LogNotifier()
    now = 2_000_000_000.0
    user = core.ensure_user(db, now - rights.INACTIVE_DAYS * 86400 - 10, "old@x.in")
    active = core.ensure_user(db, now - 86400, "new@x.in")
    root_of = lambda uid: drive.LocalDrive(tmp_path / uid)
    assert rights.sweep_inactive(db, now, notifier, root_of) == {"warned": 1, "erased": 0}  # warning first
    assert rights.sweep_inactive(db, now + 3600, notifier, root_of) == {"warned": 0, "erased": 0}  # not before 48 hours
    assert rights.sweep_inactive(db, now + rights.WARN_BEFORE_S, notifier, root_of) == {"warned": 0, "erased": 1}
    assert db.execute("SELECT deleted_at FROM users WHERE id=?", (user,)).fetchone()[0] is not None
    assert db.execute("SELECT deleted_at FROM users WHERE id=?", (active,)).fetchone()[0] is None


def test_coming_back_after_the_warning_keeps_the_account(tmp_path):
    db = core.connect(":memory:")
    now = 2_000_000_000.0
    user = core.ensure_user(db, now - rights.INACTIVE_DAYS * 86400 - 10, "back@x.in")
    root_of = lambda uid: drive.LocalDrive(tmp_path / uid)
    rights.sweep_inactive(db, now, privacy.LogNotifier(), root_of)
    rights.touch(db, now + 60, user)  # opened the app
    assert rights.sweep_inactive(db, now + rights.WARN_BEFORE_S, privacy.LogNotifier(), root_of)["erased"] == 0


def test_s3_writes_are_encrypted_at_rest(monkeypatch):
    from moto import mock_aws
    for k, v in {"AWS_ACCESS_KEY_ID": "test", "AWS_SECRET_ACCESS_KEY": "test", "AWS_DEFAULT_REGION": "ap-south-1"}.items():
        monkeypatch.setenv(k, v)
    with mock_aws():
        s3 = s3drive.client()
        s3.create_bucket(Bucket="files", CreateBucketConfiguration={"LocationConstraint": "ap-south-1"})
        api = TestClient(create_app(env="dev", db_path=":memory:", tick_seconds=0, storage=lambda uid: s3drive.S3Drive(s3, "files", f"drive/{uid}/")))
        api.put("/drive/file", params={"path": "a.txt"}, content=b"x")
        key = s3.list_objects_v2(Bucket="files")["Contents"][0]["Key"]
        assert s3.head_object(Bucket="files", Key=key)["ServerSideEncryption"] == "AES256"
