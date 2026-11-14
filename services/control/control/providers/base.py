"""The one interface every GPU cloud implements. One file per provider next to this one."""
from typing import Protocol, TypedDict


class NodeStatus(TypedDict):
    # provisioning -> verifying (health gate) -> preparing (drive + app) -> ready, or failed / gone
    state: str
    idle_seconds: float  # node-reported; only used for the idle stop, never for billing
    gpu_busy: bool  # an export or render is running, so idle must not kill it
    address: str | None  # where the stream client connects once ready
    # Live readings for the tray panel, overlay and Control Center. Display only, never billing.
    # Keys: gpu_model, gpu_util, vram_used_gb, vram_total_gb, gpu_temp_c, cpu_model, cpu_cores, cpu_util,
    # ram_used_gb, ram_total_gb, and simulated=True on the mock.
    metrics: dict | None


class Provider(Protocol):
    name: str
    latency_ms: float  # to the user's region; live sessions only use providers inside the budget

    def capacity(self, gpu_class: str) -> bool: ...
    def price_paise_per_hour(self, gpu_class: str) -> int: ...
    def create_node(self, name: str, gpu_class: str) -> str: ...  # name is the session id, so orphans can be matched
    def status(self, node_id: str) -> NodeStatus: ...
    def stop_node(self, node_id: str) -> None: ...  # ask the node agent to save the app and flush the drive
    def destroy_node(self, node_id: str) -> None: ...
    def list_nodes(self) -> list[dict]: ...  # [{"id": ..., "name": ...}]
