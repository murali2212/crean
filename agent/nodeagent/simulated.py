"""Simulated hardware for the mock cloud and for tests. The agent logic is the real one; only these
readings and effects are made up, and every reading is flagged `simulated: True` so no screen can
present them as real."""
from __future__ import annotations

import math
import time
from typing import Callable

from .agent import Agent, Transport


class SimulatedMachine:
    """Shared with the mock provider: tests flip `gpu_busy`, `bad_gpu`, `app_quit` and set `last_input`."""

    def __init__(self, gpu_class: str, clock: Callable[[], float] = time.time):
        self.gpu_class, self.clock = gpu_class, clock
        self.vram = int(gpu_class.split("-")[1])
        self.started = clock()
        self.last_input: float | None = None
        self.gpu_busy = False
        self.bad_gpu = False  # reports a smaller GPU than ordered, so the health gate fails
        self.app_quit = False  # the user quit the app from its own menu
        self.mounted: dict | None = None
        self.app_id: str | None = None
        self.pins: list[str] = []
        self.saves = 0
        self.flushes = 0
        self.off = False


class _Probes:
    def __init__(self, m: SimulatedMachine):
        self.m = m

    def health(self):
        vram = self.m.vram // 2 if self.m.bad_gpu else self.m.vram
        return {"simulated": True, "gpu_model": f"Simulated GPU, {vram} GB", "vram_gb": vram, "driver_version": "551.86",
                "encoder_ok": True, "display_ok": True, "disk_free_gb": 200, "net_mbps": 900}

    def idle_seconds(self):
        return max(0.0, self.m.clock() - (self.m.last_input or self.m.started))

    def gpu_busy(self):
        return self.m.gpu_busy

    def metrics(self):
        now, vram = self.m.clock(), self.m.vram

        def wave(period, low, high):  # made-up numbers that move
            return round(low + (high - low) * (0.5 + 0.5 * math.sin(now / period)), 1)

        return {"simulated": True, "gpu_model": f"Simulated GPU, {vram} GB", "gpu_util": wave(7, 20, 85),
                "vram_used_gb": wave(11, 3, vram * 0.7), "vram_total_gb": vram, "cpu_util": wave(5, 10, 60),
                "ram_used_gb": wave(13, 6, 20), "ram_total_gb": 32, "gpu_temp_c": wave(17, 48, 71),
                "cpu_model": "Simulated 8-core CPU", "cpu_cores": 8}


class _Drive:
    def __init__(self, m):
        self.m = m

    def mount(self, creds):
        self.m.mounted = creds

    def flush(self):
        self.m.flushes += 1


class _App:
    def __init__(self, m):
        self.m = m

    def restore_settings(self, app_id):
        pass

    def start(self, app_id, open_path):
        self.m.app_id = app_id

    def running(self):
        return not self.m.app_quit

    def save(self):
        self.m.saves += 1

    def save_settings(self, app_id):
        pass


class _Stream:
    def __init__(self, m):
        self.m = m

    def pair(self, pin):
        self.m.pins.append(pin)


class _Power:
    def __init__(self, m):
        self.m = m

    def shutdown(self):
        self.m.off = True


def simulated_agent(machine: SimulatedMachine, transport: Transport) -> Agent:
    m = machine
    return Agent(transport=transport, probes=_Probes(m), drive=_Drive(m), app=_App(m), stream=_Stream(m), power=_Power(m), clock=m.clock)
