"""The agent's state machine. Every outside effect is a small object passed in, so the same code runs on a
real Windows GPU machine (windows.py) and inside the mock cloud with simulated hardware (simulated.py).

One `run_once()` is one round trip to the control plane:

    verifying  send the health report. The control plane checks it against what was ordered.
               Failed: it answers "shutdown" and the machine is destroyed and replaced.
    preparing  mount the user's drive, restore the app's settings, start the app alone for streaming.
    ready      report idle time, whether the GPU is busy, and live readings. Load a pairing PIN when given.
    saved      after "save_and_stop": the app was saved, its settings stored, the drive flushed.

Dead-man lease: each answer carries `lease_until`. If the control plane cannot be reached past that
time, the agent saves, flushes and shuts the machine down by itself, so nothing runs up a bill.
"""
from __future__ import annotations

import logging
import time
from dataclasses import dataclass, field
from enum import Enum
from typing import Any, Callable, Protocol

log = logging.getLogger("nodeagent")


class Command(str, Enum):
    RUN = "run"
    SAVE_AND_STOP = "save_and_stop"
    SHUTDOWN = "shutdown"  # health gate failed: nothing to save, just go


class Probes(Protocol):
    def health(self) -> dict: ...  # gpu_model, vram_gb, driver_version, encoder_ok, display_ok, disk_free_gb, net_mbps
    def idle_seconds(self) -> float: ...  # seconds since the last keyboard or mouse input reached the app
    def gpu_busy(self) -> bool: ...  # an export or render is running, so the idle stop must wait
    def metrics(self) -> dict: ...  # display only, never billing


class Drive(Protocol):
    def mount(self, creds: dict) -> None: ...
    def flush(self) -> None: ...  # block until every write has reached cloud storage


class AppHost(Protocol):
    def restore_settings(self, app_id: str) -> None: ...
    def start(self, app_id: str, open_path: str | None) -> None: ...
    def running(self) -> bool: ...
    def save(self) -> None: ...
    def save_settings(self, app_id: str) -> None: ...


class Stream(Protocol):
    def pair(self, pin: str) -> None: ...  # load the one-time PIN into the stream host


class Power(Protocol):
    def shutdown(self) -> None: ...


Transport = Callable[[dict], dict]  # sends a report, returns the control plane's answer, raises when unreachable


@dataclass
class Agent:
    transport: Transport
    probes: Probes
    drive: Drive
    app: AppHost
    stream: Stream
    power: Power
    clock: Callable[[], float] = time.time
    step: str = "verifying"
    lease_until: float | None = None
    boot: dict = field(default_factory=dict)
    paired: set = field(default_factory=set)
    error: str | None = None

    @property
    def done(self) -> bool:
        return self.step in ("saved", "failed", "off")

    def _send(self, report: dict) -> dict | None:
        try:
            answer = self.transport(report)
        except Exception as e:  # unreachable, timeout, 5xx: the lease decides what happens
            log.warning("control plane unreachable: %s", e)
            if self.lease_until is not None and self.clock() > self.lease_until:
                log.error("lease expired, saving and shutting down")
                self._save_and_stop(shutdown=True)
            return None
        self.lease_until = answer.get("lease_until", self.lease_until)
        return answer

    def _readings(self) -> dict:
        return {"idle_seconds": self.probes.idle_seconds(), "gpu_busy": self.probes.gpu_busy(),
                "metrics": self.probes.metrics(), "app_exited": not self.app.running(), "paired": sorted(self.paired)}

    def _save_and_stop(self, shutdown: bool) -> None:
        # Order matters: the app writes its files, settings are copied to the drive, then the drive is flushed.
        if self.step == "ready":
            for what, fn in (("app save", self.app.save), ("settings save", lambda: self.app.save_settings(self.boot["app_id"]))):
                try:
                    fn()
                except Exception as e:  # keep going: flushing what was saved still matters
                    log.error("%s failed: %s", what, e)
        try:
            self.drive.flush()
        except Exception as e:
            log.error("drive flush failed: %s", e)
        self.step = "saved"
        if shutdown:
            self.step = "off"
            self.power.shutdown()

    def _prepare(self, boot: dict) -> None:
        self.boot = boot
        self.drive.mount(boot["drive"])
        self.app.restore_settings(boot["app_id"])
        self.app.start(boot["app_id"], boot.get("open_path"))
        self.step = "ready"

    def _obey(self, answer: dict) -> None:
        pin = answer.get("pair_pin")
        if pin and pin not in self.paired:
            self.stream.pair(pin)
            self.paired.add(pin)
        if answer.get("command") == Command.SAVE_AND_STOP:
            self._save_and_stop(shutdown=False)
            self._send({"step": self.step})  # tell the control plane the files are safe, so it can destroy the machine

    def run_once(self) -> None:
        if self.done:
            return
        if self.step == "verifying":
            answer = self._send({"step": "verifying", "health": self.probes.health()})
            if answer is None:
                return
            if answer.get("command") == Command.SHUTDOWN:
                self.step = "failed"
                self.power.shutdown()
                return
            if answer.get("boot"):
                self.boot = answer["boot"]
                self.step = "preparing"
        if self.step == "preparing":
            try:
                answer = self._send({"step": "preparing"})
                if answer is None:
                    return
                self._prepare(answer.get("boot") or self.boot)
            except Exception as e:
                self.error = str(e)
                self.step = "failed"
                self._send({"step": "failed", "error": self.error})
                self.power.shutdown()
                return
        answer = self._send({"step": self.step, **self._readings()})
        if answer:
            self._obey(answer)

    def run_forever(self, every_s: float = 10.0) -> None:
        while not self.done:
            self.run_once()
            time.sleep(every_s)
