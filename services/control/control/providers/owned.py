"""A GPU machine you already own and keep switched on (first real node: an Ubuntu box running Blender).

Nothing is created or destroyed. Each session borrows the machine: the control plane writes the agent's
boot.json over SSH and restarts the agent service; when the session ends it stops the service, which
closes the app and unmounts the drive (images/ubuntu-node/crean-agent.service). One session at a time.

Switch on with CONTROL_PROVIDERS=owned and:
  CONTROL_OWNED_HOST               user@address of the machine (key-based SSH login, user with sudo)
  CONTROL_OWNED_SSH_KEY            optional private key file for that login
  CONTROL_OWNED_SUNSHINE_PASSWORD  the Sunshine web password set by images/ubuntu-node/setup.sh
  CONTROL_OWNED_GPU_CLASSES        optional, default gpu-16 (Blender). Never add gpu-24: Resolve needs Windows
  CONTROL_PUBLIC_URL               the control plane address the machine can reach
"""
import json
import logging
import subprocess

log = logging.getLogger("control")


def ssh_runner(host, key=None, timeout=60):
    base = ["ssh", "-o", "BatchMode=yes", "-o", "StrictHostKeyChecking=accept-new", "-o", "ConnectTimeout=10"]
    if key:
        base += ["-i", key]

    def run(command, stdin=None):
        r = subprocess.run(base + [host, command], input=stdin, capture_output=True, text=True, timeout=timeout)
        if r.returncode != 0:
            raise RuntimeError(f"ssh {host} '{command}' failed: {r.stderr.strip()[:300]}")
        return r.stdout
    return run


class OwnedProvider:
    latency_ms = 10

    def __init__(self, host, control_url, sunshine_password, gpu_classes=("gpu-16",), key=None, run=None, name="owned"):
        self.name, self.host, self.control_url = name, host, control_url
        self.sunshine_password, self.gpu_classes = sunshine_password, set(gpu_classes)
        self.address = host.split("@")[-1]
        self.run = run or ssh_runner(host, key)
        self.node = None  # {"id", "name"} while a session holds the machine

    def capacity(self, gpu_class):
        return gpu_class in self.gpu_classes and self.node is None

    def price_paise_per_hour(self, gpu_class):
        return 0  # already paid for, so it is always the first choice

    def create_node(self, name, gpu_class, bootstrap):
        if self.node is not None:
            raise RuntimeError(f"{self.name} is busy with session {self.node['name']}")
        boot = {"control_url": self.control_url, "token": bootstrap["token"], "sunshine_password": self.sunshine_password,
                "on_stop": "end_session", "mountpoint": "/mnt/crean", "display": ":0"}
        # /etc/crean belongs to the login user, which is also the user the agent service runs as (setup.sh).
        self.run('sudo install -d -m 700 -o "$USER" /etc/crean && umask 077 && cat > /etc/crean/boot.json', stdin=json.dumps(boot))
        self.run("sudo systemctl restart crean-agent")
        self.node = {"id": f"{self.name}-{name}", "name": name}
        return self.node["id"]

    def status(self, node_id):
        if not self.node or self.node["id"] != node_id:
            return {"state": "gone", "address": None}
        return {"state": "running", "address": self.address}  # the machine is always on; the agent reports readiness

    def allow_stream(self, node_id, ip):
        # shortcut: the owned machine's firewall is set once by setup.sh (stream ports open to the local network).
        log.info("%s: stream for %s from %s", self.name, node_id, ip)

    def stop_node(self, node_id):
        pass

    def destroy_node(self, node_id):
        if not self.node or self.node["id"] != node_id:
            return
        try:
            self.run("sudo systemctl stop crean-agent && rm -f /etc/crean/boot.json")
        finally:
            self.node = None

    def list_nodes(self):
        return [dict(self.node)] if self.node else []
