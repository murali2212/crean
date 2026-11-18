"""Entry point on the node: `python -m nodeagent`. The provider writes boot.json at machine creation
(cloud user data); it holds the control plane URL and this machine's one-time agent token."""
import json
import logging
import os
from pathlib import Path

from .agent import Agent
from .windows import RcloneDrive, SunshineStream, WindowsAppHost, WindowsPower, WindowsProbes, http_transport

BOOT = Path(os.getenv("NODEAGENT_BOOT", r"C:\ProgramData\nodeagent\boot.json"))


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    cfg = json.loads(BOOT.read_text())
    letter = cfg.get("drive_letter", "Z")
    agent = Agent(
        transport=http_transport(cfg["control_url"], cfg["token"]),
        probes=WindowsProbes(cfg["control_url"], cfg.get("system_drive", "C")),
        drive=RcloneDrive(letter, cfg.get("cache_dir", r"D:\drive-cache")),
        app=WindowsAppHost(letter),
        stream=SunshineStream(cfg.get("sunshine_user", "agent"), cfg["sunshine_password"]),
        power=WindowsPower(),
    )
    agent.run_forever(cfg.get("every_s", 10))


if __name__ == "__main__":
    main()
