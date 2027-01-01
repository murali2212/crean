"""The real effects on an Ubuntu GPU machine (Blender). Standard library only.

Tools expected on the machine (images/ubuntu-node/setup.sh installs them): NVIDIA driver with nvidia-smi,
ffmpeg, rclone + fuse3, Sunshine, Blender, xprintidle and xdotool, and an X display (a monitor, or a
virtual one for a headless machine). Paths can be overridden in boot.json.
Untested on real hardware until the first Ubuntu machine is connected; see `shortcut:` notes.
"""
from __future__ import annotations

import logging
import os
import shutil
import subprocess
import time
from pathlib import Path

from .windows import RcloneDrive, WindowsProbes, _run

log = logging.getLogger("nodeagent")

# Where each app keeps the settings that must follow the user between machines.
APPS = {
    "blender": {
        "exe": "blender",
        "settings": ["~/.config/blender/4.2/config", "~/.config/blender/4.2/scripts"],
        "window_class": "Blender",
    },
}


def _x_env(display: str) -> dict:
    return {**os.environ, "DISPLAY": display}


class LinuxProbes(WindowsProbes):
    """GPU, encoder and network checks are the same commands as on Windows (nvidia-smi, ffmpeg, HTTP)."""

    def __init__(self, control_url: str, display: str = ":0"):
        super().__init__(control_url)
        self.display = display

    def _display_ok(self) -> bool:
        try:
            out = _run(["xrandr", "--listmonitors"], timeout=10) if shutil.which("xrandr") else ""
        except Exception:
            return False
        return "Monitors: 0" not in out and bool(out)

    def health(self) -> dict:
        g = self._gpu()
        return {"gpu_model": g["gpu_model"], "vram_gb": g["vram_gb"], "driver_version": g["driver_version"],
                "encoder_ok": self._encoder_ok(), "display_ok": self._display_ok(),
                "disk_free_gb": round(shutil.disk_usage("/").free / 1024**3), "net_mbps": self._net_mbps()}

    def idle_seconds(self) -> float:
        # xprintidle prints milliseconds since the last keyboard or mouse input on the X display, which is
        # where the streamed input arrives.
        try:
            return float(subprocess.run(["xprintidle"], capture_output=True, text=True, timeout=5,
                                        env=_x_env(self.display), check=True).stdout.strip()) / 1000
        except Exception:
            return 0.0  # unknown idle never stops a session by mistake

    def _cpu_util(self) -> float:
        fields = [int(x) for x in Path("/proc/stat").read_text().splitlines()[0].split()[1:]]
        now = (fields[3] + fields[4], sum(fields))  # idle + iowait, total
        prev, self._cpu = self._cpu, now
        if not prev or now[1] == prev[1]:
            return 0.0
        return round(100 * (1 - (now[0] - prev[0]) / (now[1] - prev[1])), 1)

    def metrics(self) -> dict:
        g = self._gpu()
        mem = {k: int(v.split()[0]) for k, v in (line.split(":", 1) for line in Path("/proc/meminfo").read_text().splitlines())}
        cpu_model = next((line.split(":", 1)[1].strip() for line in Path("/proc/cpuinfo").read_text().splitlines()
                          if line.startswith("model name")), "unknown")
        return {"gpu_model": g["gpu_model"], "gpu_util": g["gpu_util"], "vram_used_gb": g["vram_used_gb"], "vram_total_gb": g["vram_gb"],
                "gpu_temp_c": g["gpu_temp_c"], "cpu_model": cpu_model, "cpu_cores": os.cpu_count(), "cpu_util": self._cpu_util(),
                "ram_used_gb": round((mem["MemTotal"] - mem["MemAvailable"]) / 1024**2, 1), "ram_total_gb": round(mem["MemTotal"] / 1024**2)}


class LinuxDrive(RcloneDrive):
    """The user's cloud drive mounted at a folder (Linux has no drive letters). Flush is the same as on Windows."""

    def __init__(self, mountpoint: str, cache_dir: str, rclone: str = "rclone", cache_max: str = "100G"):
        super().__init__("", cache_dir, rclone, cache_max)
        self.mountpoint = mountpoint

    def mount(self, creds: dict) -> None:
        if creds["kind"] != "s3":
            raise RuntimeError(f"storage kind {creds['kind']} cannot be mounted on a cloud machine")
        conf = Path(self.cache_dir) / "rclone.conf"
        conf.parent.mkdir(parents=True, exist_ok=True)
        conf.write_text("[drive]\ntype = s3\nprovider = {}\nregion = {}\naccess_key_id = {}\nsecret_access_key = {}\nsession_token = {}\n{}".format(
            creds.get("provider", "AWS"), creds["region"], creds["access_key_id"], creds["secret_access_key"], creds.get("session_token", ""),
            f"endpoint = {creds['endpoint']}\n" if creds.get("endpoint") else ""))
        conf.chmod(0o600)  # holds short-lived keys
        Path(self.mountpoint).mkdir(parents=True, exist_ok=True)
        remote = f"drive:{creds['bucket']}/{creds['prefix'].rstrip('/')}"
        self.proc = subprocess.Popen([self.rclone, "mount", remote, self.mountpoint, "--config", str(conf),
                                      "--vfs-cache-mode", "full", "--vfs-cache-max-size", self.cache_max, "--cache-dir", self.cache_dir,
                                      "--rc", "--rc-addr", "127.0.0.1:5572", "--rc-no-auth"])
        for _ in range(60):
            if os.path.ismount(self.mountpoint):
                return
            time.sleep(1)
        raise RuntimeError("drive did not mount within 60 seconds")

    def unmount(self) -> None:
        subprocess.run(["fusermount3", "-uz", self.mountpoint], check=False)
        if self.proc and self.proc.poll() is None:
            self.proc.terminate()


class LinuxAppHost:
    def __init__(self, mountpoint: str, display: str = ":0", exes: dict | None = None):
        self.mountpoint, self.display = mountpoint, display
        self.exes = exes or {}
        self.proc = None
        self.app_id = None

    def _settings_store(self, app_id: str) -> Path:
        return Path(self.mountpoint) / ".settings" / f"{app_id}-linux"

    def restore_settings(self, app_id: str) -> None:
        store = self._settings_store(app_id)
        for i, src in enumerate(APPS[app_id]["settings"]):
            saved = store / str(i)
            if saved.exists():
                shutil.copytree(saved, Path(src).expanduser(), dirs_exist_ok=True)

    def save_settings(self, app_id: str) -> None:
        store = self._settings_store(app_id)
        for i, src in enumerate(APPS[app_id]["settings"]):
            if Path(src).expanduser().exists():
                shutil.copytree(Path(src).expanduser(), store / str(i), dirs_exist_ok=True)

    def start(self, app_id: str, open_path: str | None) -> None:
        if app_id not in APPS:
            raise RuntimeError(f"{app_id} does not run on Linux machines")
        self.app_id = app_id
        exe = self.exes.get(app_id, APPS[app_id]["exe"])
        args = [exe] + ([str(Path(self.mountpoint) / open_path)] if open_path else [])
        self.proc = subprocess.Popen(args, env=_x_env(self.display))

    def running(self) -> bool:
        return self.proc is not None and self.proc.poll() is None

    def save(self) -> None:
        # shortcut: Ctrl+S to the app's window, then a grace period. Replace with a Blender startup script that
        # saves on request once the first machine works.
        if not self.running():
            return
        cls = APPS[self.app_id]["window_class"]
        subprocess.run(["xdotool", "search", "--class", cls, "windowactivate", "--sync", "key", "ctrl+s"],
                       env=_x_env(self.display), check=False, timeout=15)
        time.sleep(8)

    def close(self) -> None:
        if self.running():
            self.proc.terminate()
            try:
                self.proc.wait(timeout=20)
            except subprocess.TimeoutExpired:
                self.proc.kill()


class LinuxPower:
    """`poweroff` for rented machines that are destroyed after each session. `end_session` for a machine you
    own and keep running: close the app and unmount the drive, but leave the machine on."""

    def __init__(self, mode: str, app: LinuxAppHost, drive: LinuxDrive):
        self.mode, self.app, self.drive = mode, app, drive

    def shutdown(self) -> None:
        if self.mode == "poweroff":
            subprocess.run(["systemctl", "poweroff"], check=False)
            return
        self.app.close()
        self.drive.unmount()
