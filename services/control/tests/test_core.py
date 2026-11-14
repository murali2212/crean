import inspect

import pytest
from fastapi.testclient import TestClient

from control import core, drive, work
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
    assert all(p.list_nodes() == [] for p in providers)


def test_idle_stop_after_20_minutes_but_not_while_gpu_is_busy(env):
    db, providers, clock, user = env
    core.credit(db, clock.t, user, 99900, "topup", "t1")
    sid = boot(db, providers, clock, user)
    node = providers[0].nodes[core.get_session(db, sid)["node_id"]]
    node["gpu_busy"] = True  # an export is running
    run(db, providers, clock, 21 * 60)
    assert core.get_session(db, sid)["state"] == "running"
    node["gpu_busy"] = False
    run(db, providers, clock, 60)
    s = core.get_session(db, sid)
    assert (s["state"], s["stop_reason"]) == ("stopped", "idle")


def test_session_stops_after_5_minutes_without_the_app_but_not_mid_export(env):
    db, providers, clock, user = env
    core.credit(db, clock.t, user, 99900, "topup", "t1")
    sid = boot(db, providers, clock, user)
    node = providers[0].nodes[core.get_session(db, sid)["node_id"]]
    run(db, providers, clock, 200)
    core.seen(db, clock.t, user)  # the app checked in
    run(db, providers, clock, 200)
    assert core.get_session(db, sid)["state"] == "running"
    node["gpu_busy"] = True
    run(db, providers, clock, 400)  # app gone for 10 minutes, but an export is running
    assert core.get_session(db, sid)["state"] == "running"
    node["gpu_busy"] = False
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


def test_node_failing_health_gate_is_destroyed_and_not_billed(env):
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
        drive.resolve(tmp_path, bad)


def test_drive_delete_is_recoverable_and_uploads_never_overwrite(tmp_path):
    (tmp_path / "a.txt").write_text("one")
    assert drive.unique(tmp_path / "a.txt").name == "a (2).txt"
    drive.trash(tmp_path, "a.txt")
    assert drive.listdir(tmp_path, "") == []
    assert [p.read_text() for p in (tmp_path / ".trash").iterdir()] == ["one"]  # still there
    with pytest.raises(drive.DriveError):
        drive.trash(tmp_path, "")  # the root itself can never be trashed


# ---- projects and renders ----------------------------------------------------

def test_project_lifecycle_keeps_folder_and_record_in_step(env, tmp_path):
    db, _, clock, user = env
    pid = work.create_project(db, tmp_path, clock.t, user, "Short Film", "blender")
    assert (tmp_path / "Projects/Short Film/Exports").is_dir()
    with pytest.raises(core.GateError):
        work.create_project(db, tmp_path, clock.t, user, "Short Film", "blender")
    with pytest.raises(core.GateError):
        work.create_project(db, tmp_path, clock.t, user, "Game", "unreal")  # not available yet
    (tmp_path / "Projects/Short Film/Assets/tex.png").write_bytes(b"12345")
    drive.invalidate(tmp_path)
    work.rename_project(db, tmp_path, clock.t, user, pid, "Feature")
    copy = work.duplicate_project(db, tmp_path, clock.t, user, pid)
    listed = {p["name"]: p for p in work.projects(db, tmp_path, user)}
    assert set(listed) == {"Feature", "Feature copy"} and listed["Feature copy"]["size_bytes"] == 5
    assert listed["Feature"]["thumb"] == "Projects/Feature/Assets/tex.png"
    work.delete_project(db, tmp_path, clock.t, user, copy)
    assert [p["name"] for p in work.projects(db, tmp_path, user)] == ["Feature"]
    assert any("Feature copy" in p.name for p in (tmp_path / ".trash").iterdir())  # soft delete


def test_render_job_charges_per_frame_and_fails_cleanly_when_credits_run_out(env, tmp_path):
    db, _, clock, user = env
    pid = work.create_project(db, tmp_path, clock.t, user, "Shot", "blender")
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
    pid = work.create_project(db, tmp_path, clock.t, user, "Shot", "blender")
    rid = work.submit_render(db, clock.t, user, pid, "a", 1, 10)
    work.tick_renders(db, clock.t + 100, simulate=False)
    assert work.get_render(db, user, rid)["state"] == "queued"  # nothing pretends to render
    work.cancel_render(db, clock.t, user, rid)
    assert work.get_render(db, user, rid)["state"] == "cancelled" and core.balance(db, user) == core.TRIAL_PAISE


# ---- HTTP --------------------------------------------------------------------

@pytest.fixture
def api(tmp_path):
    return TestClient(create_app(env="dev", db_path=":memory:", tick_seconds=0, storage=tmp_path))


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
    prod = TestClient(create_app(env="prod", db_path=":memory:", providers=[], tick_seconds=0, storage=tmp_path))
    assert prod.get("/state").status_code == 401
    assert prod.post("/wallet/topup", json={"amount_paise": 10000, "idem_key": "abcdefgh"}).status_code == 401
