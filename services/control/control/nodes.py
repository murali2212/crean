"""The control plane's side of the node agent: token, health gate, lease, provider scores (plan S6, S7).

The agent on each machine POSTs a report every few seconds. The answer renews its lease and tells it what
to do. Readiness, idle time and readings come from these reports. Billing never does: the meter uses the
control plane's own record of when the machine became usable.
"""
import hashlib
import json
import secrets

from .catalog import APP_BY_ID

LEASE_S = 120  # the agent must report within this; past it the agent saves and powers off by itself
SAVE_TIMEOUT_S = 120  # after save-and-stop, the machine is destroyed once saved or after this long
BOOT_TIMEOUT_S = 12 * 60  # a machine not ready by then is replaced
MAX_ATTEMPTS = 2  # machines tried per launch before giving up
MIN_DRIVER = (550, 0)
MIN_DISK_GB = 50
MIN_NET_MBPS = 100
SCORE_FLOOR = 0.5  # providers below this are only used when nothing else is available


class AgentAuthError(Exception):
    pass


def new_token():
    token = secrets.token_urlsafe(32)
    return token, hash_token(token)


def hash_token(token):
    return hashlib.sha256(token.encode()).hexdigest()


def check_health(report, gpu_class):
    """Problems found by the health gate, empty when the machine is what was ordered."""
    problems = []
    want_vram = int(gpu_class.split("-")[1])
    if int(report.get("vram_gb") or 0) < want_vram:
        problems.append(f"GPU has {report.get('vram_gb')} GB, ordered {want_vram} GB")
    try:
        driver = tuple(int(x) for x in str(report.get("driver_version", "0")).split(".")[:2])
    except ValueError:
        driver = (0, 0)
    if driver < MIN_DRIVER:
        problems.append(f"driver {report.get('driver_version')} is older than {'.'.join(map(str, MIN_DRIVER))}")
    if not report.get("encoder_ok"):
        problems.append("hardware encoder not working")
    if not report.get("display_ok"):
        problems.append("virtual display not attached")
    if float(report.get("disk_free_gb") or 0) < MIN_DISK_GB:
        problems.append(f"only {report.get('disk_free_gb')} GB free disk")
    if float(report.get("net_mbps") or 0) < MIN_NET_MBPS:
        problems.append(f"network {report.get('net_mbps')} Mbps is below {MIN_NET_MBPS}")
    return problems


# ---- provider scores ------------------------------------------------------------------------

def scores(db):
    return {r["provider"]: r["score"] for r in db.execute("SELECT provider, score FROM provider_scores")}


def _set_score(db, now, provider, f, failure):
    row = db.execute("SELECT score, failures FROM provider_scores WHERE provider=?", (provider,)).fetchone()
    score, failures = (row["score"], row["failures"]) if row else (1.0, 0)
    db.execute("INSERT INTO provider_scores(provider, score, failures, updated_at) VALUES(?, ?, ?, ?) "
               "ON CONFLICT(provider) DO UPDATE SET score=excluded.score, failures=excluded.failures, updated_at=excluded.updated_at",
               (provider, round(f(score), 4), failures + (1 if failure else 0), now))


def penalize(db, now, provider):
    _set_score(db, now, provider, lambda s: s * 0.7, True)


def reward(db, now, provider):
    _set_score(db, now, provider, lambda s: min(1.0, s + 0.05), False)


# ---- the agent's report ---------------------------------------------------------------------

def boot_info(s, drive_creds):
    return {"app_id": s["app_id"], "open_path": s["open_path"], "drive": drive_creds(s["user_id"])}


def agent_report(db, now, token, report, drive_creds):
    """Record one agent report and return the answer. Called by POST /agent/report and by the mock cloud."""
    node = db.execute("SELECT * FROM nodes WHERE token_hash=? AND destroyed_at IS NULL", (hash_token(token),)).fetchone()
    if not node:
        raise AgentAuthError()
    s = db.execute("SELECT * FROM sessions WHERE id=?", (node["session_id"],)).fetchone()
    step = str(report.get("step", node["step"]))[:20]
    fields = {"step": step, "reported_at": now, "lease_until": now + LEASE_S}
    answer = {"lease_until": now + LEASE_S, "command": "save_and_stop" if node["stop_requested_at"] else "run"}

    if step == "verifying" and isinstance(report.get("health"), dict):
        problems = check_health(report["health"], APP_BY_ID[s["app_id"]]["gpu_class"])
        fields.update(health=json.dumps(report["health"]), health_ok=0 if problems else 1, health_problems=json.dumps(problems))
        if problems:
            answer["command"] = "shutdown"
        elif not node["stop_requested_at"]:
            answer["boot"] = boot_info(s, drive_creds)
    if step == "preparing" and node["health_ok"] == 1 and not node["stop_requested_at"]:
        answer["boot"] = boot_info(s, drive_creds)
    if step == "ready":
        fields.update(idle_seconds=float(report.get("idle_seconds") or 0), gpu_busy=1 if report.get("gpu_busy") else 0,
                      app_exited=1 if report.get("app_exited") else 0,
                      metrics=json.dumps(report.get("metrics")) if isinstance(report.get("metrics"), dict) else None)
        if s["pair_pin"] and s["state"] == "running":
            if s["pair_pin"] in (report.get("paired") or []):
                db.execute("UPDATE sessions SET pair_pin=NULL WHERE id=?", (s["id"],))
            else:
                answer["pair_pin"] = s["pair_pin"]
    if step == "failed":
        fields["health_ok"] = 0 if node["health_ok"] is None else node["health_ok"]
    with db:
        db.execute(f"UPDATE nodes SET {', '.join(f'{k}=?' for k in fields)} WHERE id=?", (*fields.values(), node["id"]))
    return answer
