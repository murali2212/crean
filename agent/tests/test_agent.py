from nodeagent.agent import Command
from nodeagent.simulated import SimulatedMachine, simulated_agent

BOOT = {"app_id": "blender", "drive": {"kind": "s3", "bucket": "b", "prefix": "drive/u1/"}, "open_path": None}


class Clock:
    t = 1000.0

    def __call__(self):
        return self.t


class Plane:
    """A fake control plane: records reports, answers with whatever the test sets."""

    def __init__(self, clock):
        self.clock, self.reports, self.up = clock, [], True
        self.command, self.pin, self.healthy = Command.RUN, None, True

    def __call__(self, report):
        if not self.up:
            raise ConnectionError("control plane down")
        self.reports.append(report)
        answer = {"lease_until": self.clock() + 120, "command": self.command, "pair_pin": self.pin}
        if report["step"] == "verifying":
            answer["command"] = Command.RUN if self.healthy else Command.SHUTDOWN
            answer["boot"] = BOOT if self.healthy else None
        if report["step"] == "preparing":
            answer["boot"] = BOOT
        return answer


def setup():
    clock = Clock()
    m = SimulatedMachine("gpu-16", clock)
    plane = Plane(clock)
    return clock, m, plane, simulated_agent(m, plane)


def test_healthy_machine_mounts_drive_starts_app_and_reports_ready():
    _, m, plane, agent = setup()
    agent.run_once()
    assert agent.step == "ready" and m.mounted == BOOT["drive"] and m.app_id == "blender"
    assert [r["step"] for r in plane.reports] == ["verifying", "preparing", "ready"]
    assert plane.reports[0]["health"]["vram_gb"] == 16 and plane.reports[-1]["metrics"]["simulated"] is True


def test_failed_health_gate_shuts_down_without_touching_the_drive():
    _, m, plane, agent = setup()
    plane.healthy = False
    agent.run_once()
    assert agent.step == "failed" and m.off and m.mounted is None


def test_pairing_pin_is_loaded_once():
    _, m, plane, agent = setup()
    agent.run_once()
    plane.pin = "4821"
    agent.run_once()
    agent.run_once()
    assert m.pins == ["4821"]


def test_save_and_stop_saves_app_then_flushes_drive_and_tells_the_plane():
    _, m, plane, agent = setup()
    agent.run_once()
    plane.command = Command.SAVE_AND_STOP
    agent.run_once()
    assert (m.saves, m.flushes, agent.step) == (1, 1, "saved") and plane.reports[-1] == {"step": "saved"}
    agent.run_once()  # done: no more reports
    assert plane.reports[-1] == {"step": "saved"}


def test_dead_man_lease_saves_and_shuts_down_when_the_plane_is_gone():
    clock, m, plane, agent = setup()
    agent.run_once()
    plane.up = False
    clock.t += 60
    agent.run_once()  # unreachable but the lease still holds: keep working
    assert not m.off and m.saves == 0
    clock.t += 120
    agent.run_once()  # lease expired
    assert m.off and m.saves == 1 and m.flushes == 1 and agent.step == "off"


def test_user_quitting_the_app_is_reported():
    _, m, plane, agent = setup()
    agent.run_once()
    m.app_quit = True
    agent.run_once()
    assert plane.reports[-1]["app_exited"] is True
