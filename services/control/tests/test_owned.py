import json

import pytest

from control.providers.owned import OwnedProvider


class FakeSsh:
    def __init__(self):
        self.calls = []

    def __call__(self, command, stdin=None):
        self.calls.append((command, stdin))
        return ""


def make():
    ssh = FakeSsh()
    return OwnedProvider("crean@192.168.1.50", "http://192.168.1.10:8787", "sunpw", ("gpu-16",), run=ssh), ssh


def test_session_borrows_and_returns_the_machine():
    p, ssh = make()
    assert p.capacity("gpu-16") and not p.capacity("gpu-24")  # Resolve (gpu-24) never lands on Linux
    node = p.create_node("s1", "gpu-16", {"token": "tok", "session_id": "s1"})
    boot = json.loads(ssh.calls[0][1])
    assert boot["token"] == "tok" and boot["on_stop"] == "end_session" and boot["control_url"] == "http://192.168.1.10:8787"
    assert "umask 077" in ssh.calls[0][0] and ssh.calls[1][0] == "sudo systemctl restart crean-agent"
    assert p.status(node) == {"state": "running", "address": "192.168.1.50"}
    assert not p.capacity("gpu-16")  # one session at a time
    with pytest.raises(RuntimeError):
        p.create_node("s2", "gpu-16", {"token": "t2", "session_id": "s2"})
    assert p.list_nodes() == [{"id": node, "name": "s1"}]
    p.destroy_node(node)
    assert "systemctl stop crean-agent" in ssh.calls[-1][0]
    assert p.status(node)["state"] == "gone" and p.capacity("gpu-16") and p.list_nodes() == []


def test_machine_is_freed_even_if_stop_fails():
    p, ssh = make()
    node = p.create_node("s1", "gpu-16", {"token": "tok", "session_id": "s1"})

    def broken(command, stdin=None):
        raise RuntimeError("ssh down")
    p.run = broken
    with pytest.raises(RuntimeError):
        p.destroy_node(node)
    assert p.capacity("gpu-16")


def test_owned_machine_is_picked_first():
    from control.core import pick_provider
    from control.providers.mock import MockProvider
    p, _ = make()
    assert pick_provider([MockProvider("mock-a", 1500, 18), p], "gpu-16") is p
    assert pick_provider([MockProvider("mock-a", 1500, 18), p], "gpu-24").name == "mock-a"
