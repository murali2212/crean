"""Linux pieces that can be checked without a GPU: config parsing, power modes, app host guards."""
import subprocess

import pytest

from nodeagent import linux


def test_only_blender_runs_on_linux(tmp_path):
    host = linux.LinuxAppHost(str(tmp_path))
    with pytest.raises(RuntimeError):
        host.start("resolve", None)


def test_settings_round_trip(tmp_path, monkeypatch):
    home = tmp_path / "home"
    monkeypatch.setenv("HOME", str(home))
    monkeypatch.setenv("USERPROFILE", str(home))
    cfg = home / ".config/blender/4.2/config"
    cfg.mkdir(parents=True)
    (cfg / "userpref.blend").write_text("prefs")
    host = linux.LinuxAppHost(str(tmp_path / "drive"))
    host.save_settings("blender")
    (cfg / "userpref.blend").unlink()
    host.restore_settings("blender")
    assert (cfg / "userpref.blend").read_text() == "prefs"


def test_end_session_closes_app_and_unmounts_but_never_powers_off(monkeypatch):
    calls = []
    monkeypatch.setattr(subprocess, "run", lambda args, **kw: calls.append(args))

    class App:
        closed = False
        def close(self): self.closed = True

    class Drive:
        unmounted = False
        def unmount(self): self.unmounted = True

    app, drive = App(), Drive()
    linux.LinuxPower("end_session", app, drive).shutdown()
    assert app.closed and drive.unmounted and calls == []
    linux.LinuxPower("poweroff", app, drive).shutdown()
    assert calls == [["systemctl", "poweroff"]]


def test_unknown_idle_never_stops_a_session(monkeypatch):
    def boom(*a, **k):
        raise FileNotFoundError("xprintidle")
    monkeypatch.setattr(subprocess, "run", boom)
    assert linux.LinuxProbes("http://x").idle_seconds() == 0.0
