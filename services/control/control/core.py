"""Wallet, launch gate, sessions and the meter. All money is integer paise."""
import json
import logging
import math
import secrets
import sqlite3
import uuid
from datetime import datetime
from pathlib import Path

from . import nodes
from .catalog import APP_BY_ID

log = logging.getLogger("control")

MIN_SESSION_MINUTES = 15  # launch gate: the wallet must cover this much
IDLE_LIMIT_S = 20 * 60
RECONNECT_GRACE_S = 5 * 60  # app closed or offline this long: save and stop
LATENCY_BUDGET_MS = 40  # live sessions never go to a provider further away than this
TRIAL_PAISE = 2500
TOPUP_AMOUNTS = (10000, 25000, 50000, 100000)
TOPUP_MIN, TOPUP_MAX = 5000, 5000000  # Rs 50 to Rs 50,000 per payment
ACTIVE_SQL = "state IN ('starting', 'running')"
# bool defaults are switches; the others are money in paise (None = off)
SETTINGS_DEFAULTS = {
    "spending_limit_paise": None,
    "low_balance_paise": 2000,
    "notify_low_balance": True,
    "notify_render_done": True,
    "ws_confirm_exit": True,  # ask "Save and stop / Keep running" when an app window is closed
    "overlay_enabled": False,  # floating performance overlay: off by default
    "overlay_on_top": True,
    "keep_in_tray": True,  # closing the main window keeps Crean running in the tray
    "stream_quality": "auto",
    "drive_letter": None,  # None: the first free letter from Z down
    "drive_cache_gb": 20,  # local cache cap for the drive letter
}
SETTINGS_CHOICES = {"stream_quality": ("auto", "sharp", "smooth"), "drive_letter": (None, *"EFGHIJKLMNOPQRSTUVWXYZ"),
                    "drive_cache_gb": (5, 10, 20, 50, 100)}


class GateError(Exception):
    """A refusal the client should show to the user. `status` is the HTTP code."""

    def __init__(self, code, status, **detail):
        super().__init__(code)
        self.code, self.status, self.detail = code, status, detail


def connect(path):
    db = sqlite3.connect(path, check_same_thread=False)
    db.row_factory = sqlite3.Row
    db.executescript((Path(__file__).parent / "schema.sql").read_text())
    have_users = {r[1] for r in db.execute("PRAGMA table_info(users)")}
    for col, kind in USER_COLUMNS.items():
        if col not in have_users:
            db.execute(f"ALTER TABLE users ADD COLUMN {col} {kind}")
    have = {r[1] for r in db.execute("PRAGMA table_info(sessions)")}
    for col, kind in SESSION_COLUMNS.items():  # databases made before these columns
        if col not in have:
            db.execute(f"ALTER TABLE sessions ADD COLUMN {col} {kind}")
    return db


USER_COLUMNS = {
    "consented_at": "REAL",          # when the user accepted the privacy notice (DPDP Act consent)
    "policy_version": "TEXT",        # which version of the notice they accepted
    "deleted_at": "REAL",            # account erased; only anonymous billing records stay (tax law)
    "display_name": "TEXT",          # the user can correct how they are called (DPDP Act s.12)
    "adult_confirmed_at": "REAL",    # confirmed 18 or older at sign-up (DPDP Act s.9)
    "last_active_at": "REAL",        # inactive accounts are erased after a warning (DPDP Act s.8(7))
    "inactive_warned_at": "REAL",
}

SESSION_COLUMNS = {
    "last_seen_at": "REAL",          # last time the desktop app checked in
    "node_token_hash": "TEXT",       # the current machine's agent token, kept before the machine exists
    "attempts": "INTEGER NOT NULL DEFAULT 0",  # machines tried; a failed health gate replaces the machine
    "open_path": "TEXT",             # "Open in cloud" on a drive file: the app opens with it
    "client_ip": "TEXT",             # stream ports are opened to this address only
    "pair_pin": "TEXT",              # one-time stream pairing PIN
    "pair_handed": "INTEGER NOT NULL DEFAULT 0",  # the desktop has fetched the PIN; it is never handed out twice
}


def audit(db, now, user_id, event, project_id=None, **detail):
    """Call inside a `with db:` block."""
    db.execute("INSERT INTO audit_log(at, user_id, project_id, event, detail) VALUES(?, ?, ?, ?, ?)",
               (now, user_id, project_id, event, json.dumps(detail)))


def activity(db, user_id, project_id=None, limit=40):
    where, args = "user_id=?", [user_id]
    if project_id:
        where, args = where + " AND project_id=?", args + [project_id]
    rows = db.execute(f"SELECT id, at, project_id, event, detail FROM audit_log WHERE {where} ORDER BY id DESC LIMIT ?", (*args, limit))
    return [{**dict(r), "detail": json.loads(r["detail"] or "{}")} for r in rows]


# ---- wallet -----------------------------------------------------------------

def balance(db, user_id):
    return db.execute("SELECT COALESCE(SUM(amount_paise), 0) FROM ledger WHERE user_id=?", (user_id,)).fetchone()[0]


def credit(db, now, user_id, amount_paise, kind, idem_key):
    """Add money once. Returns False when idem_key was already applied (replayed webhook, double click)."""
    with db:
        cur = db.execute(
            "INSERT OR IGNORE INTO ledger(user_id, amount_paise, kind, idem_key, created_at) VALUES(?, ?, ?, ?, ?)",
            (user_id, amount_paise, kind, idem_key, now),
        )
        if cur.rowcount:
            audit(db, now, user_id, "credit", amount_paise=amount_paise, kind=kind)
    return cur.rowcount == 1


def debit(db, now, user_id, amount_paise, kind, ref):
    """Call inside a `with db:` block, with an amount already clamped to the balance."""
    db.execute("INSERT INTO ledger(user_id, amount_paise, kind, ref, created_at) VALUES(?, ?, ?, ?, ?)",
               (user_id, -amount_paise, kind, ref, now))


def month_usage(db, user_id, now):
    start = datetime.fromtimestamp(now).replace(day=1, hour=0, minute=0, second=0, microsecond=0).timestamp()
    return -db.execute("SELECT COALESCE(SUM(amount_paise), 0) FROM ledger WHERE user_id=? AND kind IN ('usage', 'render') AND created_at>=?",
                       (user_id, start)).fetchone()[0]


def ensure_user(db, now, email):
    with db:  # an erased account no longer has this email, so signing up again makes a new account
        db.execute("INSERT OR IGNORE INTO users(id, email, created_at) VALUES(?, ?, ?)", (uuid.uuid4().hex, email, now))
    user_id = db.execute("SELECT id FROM users WHERE email=?", (email,)).fetchone()[0]
    # shortcut: trial credit on first sight, tie it to a verified phone number before public sign-up.
    credit(db, now, user_id, TRIAL_PAISE, "trial", f"trial:{user_id}")
    return user_id


# ---- settings ---------------------------------------------------------------

def get_settings(db, user_id):
    row = db.execute("SELECT data FROM settings WHERE user_id=?", (user_id,)).fetchone()
    stored = json.loads(row[0]) if row else {}
    return {k: stored.get(k, v) for k, v in SETTINGS_DEFAULTS.items()}  # drops keys from older versions


def save_settings(db, user_id, patch):
    for key, value in patch.items():
        if key not in SETTINGS_DEFAULTS:
            raise GateError("unknown_setting", 422, key=key)
        if key in SETTINGS_CHOICES:
            ok = value in SETTINGS_CHOICES[key]
        elif isinstance(SETTINGS_DEFAULTS[key], bool):
            ok = isinstance(value, bool)
        else:
            ok = value is None or (type(value) is int and 0 <= value <= 10_000_000)
        if not ok:
            raise GateError("bad_setting", 422, key=key)
    merged = {**get_settings(db, user_id), **patch}
    with db:
        db.execute("INSERT INTO settings(user_id, data) VALUES(?, ?) ON CONFLICT(user_id) DO UPDATE SET data=excluded.data",
                   (user_id, json.dumps(merged)))
    return merged


def over_limit(db, user_id, now, extra_paise=0):
    """True when this month's spend plus `extra_paise` would pass the user's own spending limit."""
    limit = get_settings(db, user_id)["spending_limit_paise"]
    return limit is not None and month_usage(db, user_id, now) + extra_paise > limit


# ---- sessions ---------------------------------------------------------------

def _provider(providers, name):
    return next((p for p in providers if p.name == name), None)


def pick_provider(providers, gpu_class, scores=None, exclude=()):
    """Cheapest provider with capacity inside the latency budget. Providers whose machines keep failing the
    health gate (score below the floor) are only used when no other provider can take the launch."""
    ok = [p for p in providers if p.name not in exclude and p.latency_ms <= LATENCY_BUDGET_MS and p.capacity(gpu_class)]
    scores = scores or {}
    trusted = [p for p in ok if scores.get(p.name, 1.0) >= nodes.SCORE_FLOOR]
    return min(trusted or ok, key=lambda p: p.price_paise_per_hour(gpu_class), default=None)


def get_session(db, session_id):
    return db.execute("SELECT * FROM sessions WHERE id=?", (session_id,)).fetchone()


def get_node(db, node_id):
    return db.execute("SELECT * FROM nodes WHERE id=?", (node_id,)).fetchone() if node_id else None


def _finish(db, now, session_id, state, reason):
    with db:
        s = get_session(db, session_id)
        db.execute("UPDATE sessions SET state=?, stop_reason=?, ended_at=? WHERE id=?", (state, reason, now, session_id))
        audit(db, now, s["user_id"], f"session_{state}", s["project_id"], app=s["app_id"], reason=reason, charged_paise=s["charged_paise"])


def _destroy(db, providers, now, node_id, provider_name):
    """Destroy a machine now. The row stays as the record of what ran."""
    provider = _provider(providers, provider_name)
    if provider:
        provider.destroy_node(node_id)
    with db:
        db.execute("UPDATE nodes SET destroyed_at=? WHERE id=? AND destroyed_at IS NULL", (now, node_id))


def _create_node(db, providers, now, s, provider):
    """Make a machine for the session. The token row comes first, so a machine never exists without a way
    to find it again (it is named after the session) and authenticate its agent."""
    app = APP_BY_ID[s["app_id"]]
    token, token_hash = nodes.new_token()
    with db:
        db.execute("UPDATE sessions SET provider=?, node_id=NULL, node_token_hash=?, attempts=attempts+1, rate_paise_per_hour=? WHERE id=?",
                   (provider.name, token_hash, app["rate_paise_per_hour"], s["id"]))
    node_id = provider.create_node(s["id"], app["gpu_class"], {"token": token, "session_id": s["id"]})
    with db:
        db.execute("UPDATE sessions SET node_id=? WHERE id=?", (node_id, s["id"]))
        db.execute("INSERT INTO nodes(id, session_id, provider, token_hash, created_at) VALUES(?, ?, ?, ?, ?)",
                   (node_id, s["id"], provider.name, token_hash, now))
    return node_id


def launch(db, providers, now, user_id, app_id, project_id=None, open_path=None):
    app = APP_BY_ID.get(app_id)
    if not app:
        raise GateError("unknown_app", 404)
    if app["status"] != "available":
        raise GateError("app_unavailable", 409)
    if project_id and not db.execute("SELECT 1 FROM projects WHERE id=? AND user_id=? AND deleted_at IS NULL", (project_id, user_id)).fetchone():
        raise GateError("unknown_project", 404)
    if db.execute(f"SELECT 1 FROM sessions WHERE user_id=? AND {ACTIVE_SQL}", (user_id,)).fetchone():
        raise GateError("session_active", 409)
    rate = app["rate_paise_per_hour"]
    need = math.ceil(rate * MIN_SESSION_MINUTES / 60)
    have = balance(db, user_id)
    if have < need:
        raise GateError("insufficient_credits", 402, need_paise=need, balance_paise=have)
    if over_limit(db, user_id, now, need):
        raise GateError("spending_limit", 402)
    provider = pick_provider(providers, app["gpu_class"], nodes.scores(db))
    if not provider:
        raise GateError("no_capacity", 503)

    session_id = uuid.uuid4().hex
    # Row first, machine second: a crash between the two leaves a row the next tick cleans up, never an untracked machine.
    with db:
        db.execute(
            "INSERT INTO sessions(id, user_id, app_id, project_id, provider, state, rate_paise_per_hour, created_at, last_seen_at, open_path) "
            "VALUES(?, ?, ?, ?, ?, 'starting', ?, ?, ?, ?)",
            (session_id, user_id, app_id, project_id, provider.name, rate, now, now, open_path),
        )
    try:
        _create_node(db, providers, now, get_session(db, session_id), provider)
    except Exception as e:
        _finish(db, now, session_id, "failed", "provider_error")
        raise GateError("no_capacity", 503) from e
    with db:
        if project_id:
            db.execute("UPDATE projects SET last_opened_at=? WHERE id=?", (now, project_id))
        audit(db, now, user_id, "session_launch", project_id, app=app_id)
    return session_id


def seen(db, now, user_id=None):
    """The desktop app checked in (or, with no user, the server just started): restart the reconnect grace."""
    with db:
        db.execute(f"UPDATE sessions SET last_seen_at=? WHERE {ACTIVE_SQL} AND (? IS NULL OR user_id=?)", (now, user_id, user_id))


def _charge(db, now, s):
    """Debit usage up to `now`, clamped so the wallet never goes below zero. Returns the balance after."""
    due = math.ceil(s["rate_paise_per_hour"] * (now - s["started_at"]) / 3600)
    have = balance(db, s["user_id"])
    delta = max(0, min(due - s["charged_paise"], have))
    if delta:
        with db:
            debit(db, now, s["user_id"], delta, "usage", s["id"])
            db.execute("UPDATE sessions SET charged_paise=charged_paise+? WHERE id=?", (delta, s["id"]))
    return have - delta


def stop(db, providers, now, s, reason):
    """Final charge, then ask the machine to save and stop. Billing ends here. The machine is destroyed
    once its agent reports the app saved and the drive flushed, or after SAVE_TIMEOUT_S (see `_teardown`)."""
    if s["state"] == "running":
        _charge(db, now, s)
    with db:
        db.execute("UPDATE nodes SET stop_requested_at=? WHERE session_id=? AND destroyed_at IS NULL AND stop_requested_at IS NULL", (now, s["id"]))
    _finish(db, now, s["id"], "stopped", reason)


def _replace(db, providers, now, s, node, reason):
    """The machine failed the health gate or never got ready: destroy it, lower its provider's score, and try
    another machine (another provider first). Nothing is billed: billing starts only at ready."""
    _destroy(db, providers, now, node["id"], node["provider"])
    with db:
        nodes.penalize(db, now, node["provider"])
        audit(db, now, s["user_id"], "node_replaced", s["project_id"], provider=node["provider"], reason=reason)
    if s["attempts"] >= nodes.MAX_ATTEMPTS:
        return _finish(db, now, s["id"], "failed", reason)
    gpu = APP_BY_ID[s["app_id"]]["gpu_class"]
    provider = pick_provider(providers, gpu, nodes.scores(db), exclude={node["provider"]}) or pick_provider(providers, gpu, nodes.scores(db))
    if not provider:
        return _finish(db, now, s["id"], "failed", reason)
    try:
        _create_node(db, providers, now, get_session(db, s["id"]), provider)
    except Exception:
        log.exception("replacement machine for %s could not be created", s["id"])
        _finish(db, now, s["id"], "failed", "provider_error")


def _tick_one(db, providers, now, s):
    provider = _provider(providers, s["provider"])
    if not s["node_id"]:  # the API died between asking for a machine and recording it
        found = next((n for n in provider.list_nodes() if n["name"] == s["id"]), None) if provider else None
        if not found or not s["node_token_hash"]:
            return _finish(db, now, s["id"], "failed", "launch_interrupted")
        with db:
            db.execute("UPDATE sessions SET node_id=? WHERE id=?", (found["id"], s["id"]))
            db.execute("INSERT OR IGNORE INTO nodes(id, session_id, provider, token_hash, created_at) VALUES(?, ?, ?, ?, ?)",
                       (found["id"], s["id"], provider.name, s["node_token_hash"], now))
        s = get_session(db, s["id"])

    node = get_node(db, s["node_id"])
    vm = provider.status(s["node_id"]) if provider else {"state": "gone"}
    if vm["state"] in ("failed", "gone"):
        # No final charge: we cannot tell when the machine died (it may have been during our own outage),
        # so the user pays only up to the last tick that saw it alive.
        _destroy(db, providers, now, s["node_id"], s["provider"])
        return _finish(db, now, s["id"], "failed", "node_failed")

    if s["state"] == "starting":
        if node["health_ok"] == 0:
            return _replace(db, providers, now, s, node, "health_gate")
        if node["step"] == "failed" or now - node["created_at"] >= nodes.BOOT_TIMEOUT_S:
            return _replace(db, providers, now, s, node, "boot_failed")
        if node["step"] == "ready" and node["health_ok"] == 1:  # billing starts only when the user can use the app
            with db:
                db.execute("UPDATE sessions SET state='running', started_at=?, pair_pin=?, pair_handed=0 WHERE id=?",
                           (now, f"{secrets.randbelow(10000):04d}", s["id"]))
                nodes.reward(db, now, s["provider"])
        return

    # Dead-man lease, seen from this side: an agent that stopped reporting has saved and powered off by now.
    if node["reported_at"] is not None and now - node["reported_at"] > nodes.LEASE_S:
        _destroy(db, providers, now, s["node_id"], s["provider"])
        return _finish(db, now, s["id"], "failed", "node_lost")
    if _charge(db, now, s) <= 0:
        return stop(db, providers, now, get_session(db, s["id"]), "balance")
    if over_limit(db, s["user_id"], now):
        return stop(db, providers, now, get_session(db, s["id"]), "limit")
    if node["app_exited"]:  # quit from the app's own menu: save and stop
        return stop(db, providers, now, get_session(db, s["id"]), "app_closed")
    if node["gpu_busy"]:  # never cut off an export or render in progress
        return
    if (node["idle_seconds"] or 0) >= IDLE_LIMIT_S:
        return stop(db, providers, now, get_session(db, s["id"]), "idle")
    if now - (s["last_seen_at"] or now) >= RECONNECT_GRACE_S:
        return stop(db, providers, now, get_session(db, s["id"]), "disconnected")


def _teardown(db, providers, now):
    """Machines asked to save and stop: destroy each once its agent says saved, or after the timeout."""
    for n in db.execute("SELECT * FROM nodes WHERE stop_requested_at IS NOT NULL AND destroyed_at IS NULL").fetchall():
        if n["step"] in ("saved", "failed", "off") or now - n["stop_requested_at"] >= nodes.SAVE_TIMEOUT_S:
            _destroy(db, providers, now, n["id"], n["provider"])


def simulated_drive(user_id):
    """Storage credentials for machines in the mock cloud, which mount nothing."""
    return {"kind": "simulated", "user": user_id}


def tick(db, providers, now, drive_creds=simulated_drive):
    """Run every minute (and on demand): advance launches, meter running sessions, stop on zero balance,
    idle or lost machines, finish teardowns, destroy orphans."""
    for p in providers:  # the mock cloud runs its simulated agents here; real agents report over HTTP
        pump = getattr(p, "pump", None)
        if pump:
            pump(lambda token, report: nodes.agent_report(db, now, token, report, drive_creds))
    for s in db.execute(f"SELECT * FROM sessions WHERE {ACTIVE_SQL}").fetchall():
        try:
            _tick_one(db, providers, now, s)
        except Exception:
            log.exception("tick failed for session %s", s["id"])
    _teardown(db, providers, now)
    known = {r[0] for r in db.execute(f"SELECT node_id FROM sessions WHERE {ACTIVE_SQL} AND node_id IS NOT NULL")}
    known |= {r[0] for r in db.execute("SELECT id FROM nodes WHERE destroyed_at IS NULL")}
    live = {r[0] for r in db.execute(f"SELECT id FROM sessions WHERE {ACTIVE_SQL}")}
    for provider in providers:
        for node in provider.list_nodes():
            if node["id"] not in known and node["name"] not in live:
                log.warning("destroying orphan node %s on %s", node["id"], provider.name)
                provider.destroy_node(node["id"])


def stream_connect(db, providers, now, user_id, session_id, ip):
    """Connection broker: open the machine's stream ports to the user's current address only, and hand the
    one-time pairing PIN to the desktop exactly once. Called again whenever the user's address may change."""
    s = get_session(db, session_id)
    if not s or s["user_id"] != user_id:
        raise GateError("unknown_session", 404)
    if s["state"] != "running":
        raise GateError("not_ready", 409)
    provider = _provider(providers, s["provider"])
    if s["client_ip"] != ip:
        provider.allow_stream(s["node_id"], ip)
        with db:
            db.execute("UPDATE sessions SET client_ip=? WHERE id=?", (ip, session_id))
    pin = None
    if s["pair_pin"] and not s["pair_handed"]:
        pin = s["pair_pin"]
        with db:
            db.execute("UPDATE sessions SET pair_handed=1 WHERE id=?", (session_id,))
    vm = provider.status(s["node_id"])
    return {"address": vm.get("address"), "app": APP_BY_ID[s["app_id"]]["name"], "pair_pin": pin, "simulated": not vm.get("address")}


def view(db, providers, s):
    """Session as the desktop app sees it."""
    out = {k: s[k] for k in ("id", "app_id", "project_id", "provider", "state", "stop_reason", "rate_paise_per_hour",
                             "charged_paise", "created_at", "started_at", "ended_at")}
    out["minutes_left"] = balance(db, s["user_id"]) * 60 // s["rate_paise_per_hour"]
    node = get_node(db, s["node_id"]) if s["state"] in ("starting", "running") else None
    step = node["step"] if node else None
    out["step"] = {"booting": "provisioning", "saved": "ready"}.get(step, step)
    out["idle_seconds"] = node["idle_seconds"] if node and node["step"] == "ready" else None
    out["metrics"] = json.loads(node["metrics"]) if node and node["metrics"] else None
    out["attempts"] = s["attempts"]
    return out
