"""The real effects on a Windows GPU machine. Standard library only.

Tools expected in the node image (images/ builds it): NVIDIA driver with nvidia-smi, rclone + WinFsp,
Sunshine with a virtual display driver, and the apps themselves. Paths can be overridden in boot.json.
Everything here is untested on real hardware until the week-1 spikes (plan B3); see `shortcut:` notes.
"""
from __future__ import annotations

import ctypes
import json
import logging
import shutil
import ssl
import subprocess
import time
import urllib.request
from base64 import b64encode
from pathlib import Path

log = logging.getLogger("nodeagent")

# Where each app keeps the settings that must follow the user between machines (plan addition #6).
APPS = {
    "blender": {
        "exe": r"C:\Program Files\Blender Foundation\Blender 4.2\blender.exe",
        "settings": [r"%APPDATA%\Blender Foundation\Blender\4.2\config", r"%APPDATA%\Blender Foundation\Blender\4.2\scripts"],
    },
    "resolve": {
        "exe": r"C:\Program Files\Blackmagic Design\DaVinci Resolve\Resolve.exe",
        # The free edition keeps its project library on local disk. It follows the user via the drive.
        "settings": [r"%APPDATA%\Blackmagic Design\DaVinci Resolve\Support\Resolve Disk Database",
                     r"%APPDATA%\Blackmagic Design\DaVinci Resolve\Preferences"],
    },
}


def _run(args: list[str], timeout: float = 30) -> str:
    return subprocess.run(args, capture_output=True, text=True, timeout=timeout, check=True).stdout


def _expand(p: str) -> Path:
    import os
    return Path(os.path.expandvars(p))


# ---- readings and the health gate ---------------------------------------------------------

class _LASTINPUTINFO(ctypes.Structure):
    _fields_ = [("cbSize", ctypes.c_uint), ("dwTime", ctypes.c_uint)]


class _MEMSTATUS(ctypes.Structure):
    _fields_ = [("dwLength", ctypes.c_ulong), ("dwMemoryLoad", ctypes.c_ulong), ("ullTotalPhys", ctypes.c_ulonglong),
                ("ullAvailPhys", ctypes.c_ulonglong), ("ullTotalPageFile", ctypes.c_ulonglong), ("ullAvailPageFile", ctypes.c_ulonglong),
                ("ullTotalVirtual", ctypes.c_ulonglong), ("ullAvailVirtual", ctypes.c_ulonglong), ("ullAvailExtendedVirtual", ctypes.c_ulonglong)]


class WindowsProbes:
    BUSY_GPU_UTIL = 40  # percent: above this an export or render is running, so the idle stop waits

    def __init__(self, control_url: str, drive_letter: str = "C"):
        self.control_url, self.drive_letter = control_url, drive_letter
        self._cpu = None

    def _gpu(self) -> dict:
        out = _run(["nvidia-smi", "--query-gpu=name,memory.total,memory.used,driver_version,utilization.gpu,temperature.gpu",
                    "--format=csv,noheader,nounits"])
        name, mem_total, mem_used, driver, util, temp = [x.strip() for x in out.splitlines()[0].split(",")]
        return {"gpu_model": name, "vram_gb": round(float(mem_total) / 1024), "vram_used_gb": round(float(mem_used) / 1024, 1),
                "driver_version": driver, "gpu_util": float(util), "gpu_temp_c": float(temp)}

    def _encoder_ok(self) -> bool:
        # A one-second NVENC encode of a test pattern proves hardware encoding works on this machine.
        try:
            subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-f", "lavfi", "-i", "testsrc=size=1920x1080:rate=60",
                            "-t", "1", "-c:v", "h264_nvenc", "-f", "null", "-"], check=True, timeout=30, capture_output=True)
            return True
        except Exception:
            return False

    def _display_ok(self) -> bool:
        return ctypes.windll.user32.GetSystemMetrics(80) >= 1  # SM_CMONITORS: the virtual display is attached

    def _net_mbps(self) -> float:
        start = time.monotonic()
        with urllib.request.urlopen(f"{self.control_url}/speedtest?bytes=2000000", timeout=20) as r:
            size = len(r.read())
        return round(size * 8 / 1_000_000 / max(time.monotonic() - start, 1e-3), 1)

    def health(self) -> dict:
        g = self._gpu()
        return {"gpu_model": g["gpu_model"], "vram_gb": g["vram_gb"], "driver_version": g["driver_version"],
                "encoder_ok": self._encoder_ok(), "display_ok": self._display_ok(),
                "disk_free_gb": round(shutil.disk_usage(f"{self.drive_letter}:\\").free / 1024**3), "net_mbps": self._net_mbps()}

    def idle_seconds(self) -> float:
        # shortcut: GetLastInputInfo only sees input in the calling session, so the agent's input reader must run
        # in the kiosk user's session (a scheduled task at logon), not as a session-0 service.
        info = _LASTINPUTINFO(ctypes.sizeof(_LASTINPUTINFO))
        ctypes.windll.user32.GetLastInputInfo(ctypes.byref(info))
        return max(0.0, (ctypes.windll.kernel32.GetTickCount() - info.dwTime) / 1000)

    def gpu_busy(self) -> bool:
        return self._gpu()["gpu_util"] >= self.BUSY_GPU_UTIL

    def _cpu_util(self) -> float:
        idle, kernel, user = ctypes.c_ulonglong(), ctypes.c_ulonglong(), ctypes.c_ulonglong()
        ctypes.windll.kernel32.GetSystemTimes(ctypes.byref(idle), ctypes.byref(kernel), ctypes.byref(user))
        now = (idle.value, kernel.value + user.value)
        prev, self._cpu = self._cpu, now
        if not prev or now[1] == prev[1]:
            return 0.0
        return round(100 * (1 - (now[0] - prev[0]) / (now[1] - prev[1])), 1)

    def metrics(self) -> dict:
        g = self._gpu()
        mem = _MEMSTATUS(ctypes.sizeof(_MEMSTATUS))
        ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(mem))
        import os
        return {"gpu_model": g["gpu_model"], "gpu_util": g["gpu_util"], "vram_used_gb": g["vram_used_gb"], "vram_total_gb": g["vram_gb"],
                "gpu_temp_c": g["gpu_temp_c"], "cpu_model": _run(["powershell", "-NoProfile", "(Get-CimInstance Win32_Processor).Name"]).strip(),
                "cpu_cores": os.cpu_count(), "cpu_util": self._cpu_util(),
                "ram_used_gb": round((mem.ullTotalPhys - mem.ullAvailPhys) / 1024**3, 1), "ram_total_gb": round(mem.ullTotalPhys / 1024**3)}


# ---- the drive: same letter as on the user's PC (plan S2) ----------------------------------

class RcloneDrive:
    def __init__(self, letter: str, cache_dir: str, rclone: str = "rclone", cache_max: str = "100G"):
        self.letter, self.cache_dir, self.rclone, self.cache_max = letter, cache_dir, rclone, cache_max
        self.proc = None

    def mount(self, creds: dict) -> None:
        conf = Path(self.cache_dir) / "rclone.conf"
        conf.parent.mkdir(parents=True, exist_ok=True)
        if creds["kind"] == "s3":
            conf.write_text("[drive]\ntype = s3\nprovider = {}\nregion = {}\naccess_key_id = {}\nsecret_access_key = {}\nsession_token = {}\n{}".format(
                creds.get("provider", "AWS"), creds["region"], creds["access_key_id"], creds["secret_access_key"], creds.get("session_token", ""),
                f"endpoint = {creds['endpoint']}\n" if creds.get("endpoint") else ""))
            remote = f"drive:{creds['bucket']}/{creds['prefix'].rstrip('/')}"
        else:
            raise RuntimeError(f"storage kind {creds['kind']} cannot be mounted on a cloud machine")
        # Full VFS cache on the machine's NVMe makes scrubbing 4K footage smooth after the first read.
        self.proc = subprocess.Popen([self.rclone, "mount", remote, f"{self.letter}:", "--config", str(conf),
                                      "--vfs-cache-mode", "full", "--vfs-cache-max-size", self.cache_max, "--cache-dir", self.cache_dir,
                                      "--rc", "--rc-addr", "127.0.0.1:5572", "--rc-no-auth"])
        for _ in range(60):
            if Path(f"{self.letter}:\\").exists():
                return
            time.sleep(1)
        raise RuntimeError("drive did not mount within 60 seconds")

    def flush(self, timeout_s: float = 600) -> None:
        end = time.monotonic() + timeout_s
        while time.monotonic() < end:
            stats = json.loads(_run([self.rclone, "rc", "vfs/stats", "--url", "http://127.0.0.1:5572/"]))
            cache = stats.get("diskCache", {})
            if cache.get("uploadsInProgress", 0) == 0 and cache.get("uploadsQueued", 0) == 0:
                return
            time.sleep(2)
        raise RuntimeError("drive still uploading after the flush timeout")


# ---- the app, alone on the virtual display (kiosk shell) -----------------------------------

class WindowsAppHost:
    def __init__(self, drive_letter: str):
        self.drive_letter = drive_letter
        self.proc = None

    def _settings_store(self, app_id: str) -> Path:
        return Path(f"{self.drive_letter}:\\") / ".settings" / app_id

    def restore_settings(self, app_id: str) -> None:
        store = self._settings_store(app_id)
        for i, src in enumerate(APPS[app_id]["settings"]):
            saved = store / str(i)
            if saved.exists():
                shutil.copytree(saved, _expand(src), dirs_exist_ok=True)

    def save_settings(self, app_id: str) -> None:
        store = self._settings_store(app_id)
        for i, src in enumerate(APPS[app_id]["settings"]):
            if _expand(src).exists():
                shutil.copytree(_expand(src), store / str(i), dirs_exist_ok=True)

    def start(self, app_id: str, open_path: str | None) -> None:
        args = [APPS[app_id]["exe"]] + ([f"{self.drive_letter}:\\{open_path}"] if open_path else [])
        self.proc = subprocess.Popen(args)

    def running(self) -> bool:
        return self.proc is not None and self.proc.poll() is None

    def save(self) -> None:
        # shortcut: Ctrl+S to the app's foreground window, then a grace period. Replace with each app's own
        # save hook (a Blender startup script listening locally, Resolve's scripting API) after the spike.
        if not self.running():
            return
        user32 = ctypes.windll.user32
        VK_CONTROL, VK_S, UP = 0x11, 0x53, 0x0002
        for vk, flags in ((VK_CONTROL, 0), (VK_S, 0), (VK_S, UP), (VK_CONTROL, UP)):
            user32.keybd_event(vk, 0, flags, 0)
        time.sleep(8)


# ---- stream host pairing (Sunshine) -----------------------------------------------------------

class SunshineStream:
    def __init__(self, user: str, password: str, url: str = "https://127.0.0.1:47990"):
        self.url, self.auth = url, b64encode(f"{user}:{password}".encode()).decode()

    def pair(self, pin: str) -> None:
        ctx = ssl.create_default_context()
        ctx.check_hostname, ctx.verify_mode = False, ssl.CERT_NONE  # Sunshine's own self-signed cert, localhost only
        req = urllib.request.Request(f"{self.url}/api/pin", data=json.dumps({"pin": pin, "name": "desktop"}).encode(),
                                     headers={"Authorization": f"Basic {self.auth}", "Content-Type": "application/json"}, method="POST")
        with urllib.request.urlopen(req, context=ctx, timeout=15) as r:
            if r.status != 200:
                raise RuntimeError(f"Sunshine refused the PIN: {r.status}")


class WindowsPower:
    def shutdown(self) -> None:
        subprocess.run(["shutdown", "/s", "/t", "0", "/f"], check=False)


def http_transport(control_url: str, token: str, timeout: float = 15):
    def send(report: dict) -> dict:
        req = urllib.request.Request(f"{control_url}/agent/report", data=json.dumps(report).encode(), method="POST",
                                     headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json"})
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return json.loads(r.read())
    return send
