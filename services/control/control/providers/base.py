"""The one interface every GPU cloud implements. One file per provider next to this one (plan S6).

A provider only deals with machines: create, report machine state, open stream ports, destroy. Whether a
machine is healthy and ready, how idle it is and its live readings come from the node agent on it, which
reports to the control plane directly (see control/nodes.py), so a new provider needs none of that.
"""
from typing import Protocol, TypedDict


class Bootstrap(TypedDict):
    token: str  # the agent's one-time token; the provider writes it into the machine's boot.json (user data)
    session_id: str


class MachineStatus(TypedDict):
    state: str  # provisioning | running | failed | gone
    address: str | None  # public address the stream client connects to, once running


class Provider(Protocol):
    name: str
    latency_ms: float  # to the user's region; live sessions only use providers inside the budget

    def capacity(self, gpu_class: str) -> bool: ...
    def price_paise_per_hour(self, gpu_class: str) -> int: ...
    def create_node(self, name: str, gpu_class: str, bootstrap: Bootstrap) -> str: ...  # name is the session id, so orphans can be matched
    def status(self, node_id: str) -> MachineStatus: ...
    def allow_stream(self, node_id: str, ip: str) -> None: ...  # connection broker: stream ports open to this address only
    def stop_node(self, node_id: str) -> None: ...
    def destroy_node(self, node_id: str) -> None: ...
    def list_nodes(self) -> list[dict]: ...  # [{"id": ..., "name": ...}]
