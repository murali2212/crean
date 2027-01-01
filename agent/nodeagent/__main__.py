"""Entry point on the node: `python -m nodeagent`. The provider writes boot.json at machine creation
(cloud user data, or over SSH for a machine you own); it holds the control plane URL and this machine's
one-time agent token. Windows machines run Blender and Resolve; Linux machines run Blender."""
import json
import logging
import os
import sys
from pathlib import Path

from .agent import Agent
from .windows import SunshineStream, http_transport

DEFAULT_BOOT = "/etc/crean/boot.json" if sys.platform.startswith("linux") else "C:/ProgramData/nodeagent/boot.json"
BOOT = Path(os.getenv("NODEAGENT_BOOT", DEFAULT_BOOT))


def _windows(cfg: dict) -> Agent:
    from .windows import RcloneDrive, WindowsAppHost, WindowsPower, WindowsProbes
    letter = cfg.get("drive_letter", "Z")
    return Agent(
        transport=http_transport(cfg["control_url"], cfg["token"]),
        probes=WindowsProbes(cfg["control_url"], cfg.get("system_drive", "C")),
        drive=RcloneDrive(letter, cfg.get("cache_dir", r"D:\drive-cache")),
        app=WindowsAppHost(letter),
        stream=SunshineStream(cfg.get("sunshine_user", "agent"), cfg["sunshine_password"]),
        power=WindowsPower(),
    )


def _linux(cfg: dict) -> Agent:
    from .linux import LinuxAppHost, LinuxDrive, LinuxPower, LinuxProbes
    mount, display = cfg.get("mountpoint", "/mnt/crean"), cfg.get("display", ":0")
    drive = LinuxDrive(mount, cfg.get("cache_dir", "/var/cache/crean-drive"))
    app = LinuxAppHost(mount, display, cfg.get("exes"))
    return Agent(
        transport=http_transport(cfg["control_url"], cfg["token"]),
        probes=LinuxProbes(cfg["control_url"], display),
        drive=drive,
        app=app,
        stream=SunshineStream(cfg.get("sunshine_user", "agent"), cfg["sunshine_password"]),
        power=LinuxPower(cfg.get("on_stop", "poweroff"), app, drive),
    )


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    cfg = json.loads(BOOT.read_text())
    agent = _linux(cfg) if sys.platform.startswith("linux") else _windows(cfg)
    agent.run_forever(cfg.get("every_s", 10))
    # A machine that stays on between sessions (on_stop = end_session): close the app and unmount after the
    # files are saved, so the next session starts clean.
    if getattr(agent.power, "mode", None) == "end_session":
        agent.power.shutdown()


if __name__ == "__main__":
    main()
