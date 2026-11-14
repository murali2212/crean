"""Stands in for a real GPU cloud so the control plane can be built and tested before an account exists."""
import math
import time
import uuid


class MockProvider:
    def __init__(self, name, price, latency_ms, boot_seconds=6.0, clock=time.time, has_capacity=True):
        self.name, self.price, self.latency_ms = name, price, latency_ms
        self.boot_seconds, self.clock, self.has_capacity = boot_seconds, clock, has_capacity
        self.nodes: dict[str, dict] = {}

    def capacity(self, gpu_class):
        return self.has_capacity

    def price_paise_per_hour(self, gpu_class):
        return self.price

    def create_node(self, name, gpu_class):
        node_id = f"{self.name}-{uuid.uuid4().hex[:8]}"
        self.nodes[node_id] = {"name": name, "gpu_class": gpu_class, "created": self.clock(),
                               "last_input": None, "gpu_busy": False, "failed": False}
        return node_id

    def status(self, node_id):
        n = self.nodes.get(node_id)
        if not n:
            return {"state": "gone", "idle_seconds": 0.0, "gpu_busy": False, "address": None, "metrics": None}
        now, boot = self.clock(), self.boot_seconds
        age = now - n["created"]
        if n["failed"]:
            state = "failed"
        else:
            state = "provisioning" if age < boot / 3 else "verifying" if age < 2 * boot / 3 else "preparing" if age < boot else "ready"
        idle = now - (n["last_input"] or n["created"] + boot)
        vram = int(n["gpu_class"].split("-")[1])

        def wave(period, low, high):  # made-up numbers that move, flagged as simulated below
            return round(low + (high - low) * (0.5 + 0.5 * math.sin(now / period)), 1)

        metrics = {"simulated": True, "gpu_model": f"Simulated GPU, {vram} GB", "gpu_util": wave(7, 20, 85),
                   "vram_used_gb": wave(11, 3, vram * 0.7), "vram_total_gb": vram, "cpu_util": wave(5, 10, 60),
                   "ram_used_gb": wave(13, 6, 20), "ram_total_gb": 32, "gpu_temp_c": wave(17, 48, 71),
                   "cpu_model": "Simulated 8-core CPU", "cpu_cores": 8}
        return {"state": state, "idle_seconds": max(0.0, idle), "gpu_busy": n["gpu_busy"], "address": None,
                "metrics": metrics if state == "ready" else None}

    def stop_node(self, node_id):
        pass

    def destroy_node(self, node_id):
        self.nodes.pop(node_id, None)

    def list_nodes(self):
        return [{"id": k, "name": v["name"]} for k, v in self.nodes.items()]
