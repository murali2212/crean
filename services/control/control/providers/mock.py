"""Stands in for a real GPU cloud so everything else can be built and tested before an account exists.

The machines are simulated, but each runs the real node agent (agent/nodeagent) with simulated hardware,
so launches go through the same health gate, lease and save-and-stop path as on a real cloud.
"""
import time
import uuid

from nodeagent.simulated import SimulatedMachine, simulated_agent


class MockProvider:
    simulated = True

    def __init__(self, name, price, latency_ms, boot_seconds=6.0, clock=time.time, has_capacity=True):
        self.name, self.price, self.latency_ms = name, price, latency_ms
        self.boot_seconds, self.clock, self.has_capacity = boot_seconds, clock, has_capacity
        self.nodes: dict[str, dict] = {}
        self.allowed_ips: dict[str, str] = {}
        self.bad_gpu = False  # new machines report a smaller GPU than ordered (health gate test)

    def capacity(self, gpu_class):
        return self.has_capacity

    def price_paise_per_hour(self, gpu_class):
        return self.price

    def create_node(self, name, gpu_class, bootstrap=None):
        node_id = f"{self.name}-{uuid.uuid4().hex[:8]}"
        machine = SimulatedMachine(gpu_class, self.clock)
        machine.bad_gpu = self.bad_gpu
        self.nodes[node_id] = {"name": name, "gpu_class": gpu_class, "created": self.clock(), "failed": False,
                               "machine": machine, "token": (bootstrap or {}).get("token"), "agent": None}
        return node_id

    def status(self, node_id):
        """Machine-level state only. Readiness, idle time and readings come from the agent's reports."""
        n = self.nodes.get(node_id)
        if not n:
            return {"state": "gone", "address": None}
        if n["failed"]:
            return {"state": "failed", "address": None}
        running = self.clock() - n["created"] >= self.boot_seconds / 3
        return {"state": "running" if running else "provisioning", "address": None}

    def pump(self, report):
        """Run each booted machine's agent once. `report(token, body)` is the control plane's agent endpoint."""
        self._report = report  # agents always talk to the latest one (it carries the current time)
        for n in list(self.nodes.values()):
            if not n["token"] or n["failed"] or n["machine"].off or self.clock() - n["created"] < self.boot_seconds:
                continue
            if n["agent"] is None:
                token = n["token"]
                n["agent"] = simulated_agent(n["machine"], lambda body, token=token: self._report(token, body))
            try:
                n["agent"].run_once()
            except Exception:  # an unknown token after destroy, for example: the agent just stops
                n["machine"].off = True

    def allow_stream(self, node_id, ip):
        self.allowed_ips[node_id] = ip

    def stop_node(self, node_id):
        pass

    def destroy_node(self, node_id):
        self.nodes.pop(node_id, None)

    def list_nodes(self):
        return [{"id": k, "name": v["name"]} for k, v in self.nodes.items()]
