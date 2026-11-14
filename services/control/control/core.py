"""Wallet, launch gate, sessions and the meter. All money is integer paise."""
import json
import logging
import math
import sqlite3
import uuid
from datetime import datetime
from pathlib import Path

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
    "keep_in_tray": True,  # closing the main window keeps Cura running in the tray
    "stream_quality": "auto",
}
SETTINGS_CHOICES = {"stream_quality": ("auto", "sharp", "smooth")}


class GateError(Exception):
    """A refusal the client should show to the user. `status` is the HTTP code."""

    def __init__(self, code, status, **detail):
        super().__init__(code)
        self.code, self.status, self.detail = code, status, detail


def connect(path):
    db = sqlite3.connect(path, check_same_thread=False)
    db.row_factory = sqlite3.Row
    db.executescript((Path(__file__).parent / "schema.sql").read_text())
    if "last_seen_at" not in {r[1] for r in db.execute("PRAGMA table_info(sessions)")}:  # databases made before this column
        db.execute("ALTER TABLE sessions ADD COLUMN last_seen_at REAL")
    return db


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
    with db:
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


def pick_provider(providers, gpu_class):
    """Cheapest provider with capacity inside the latency budget, or None."""
    ok = [p for p in providers if p.latency_ms <= LATENCY_BUDGET_MS and p.capacity(gpu_class)]
    return min(ok, key=lambda p: p.price_paise_per_hour(gpu_class), default=None)


def get_session(db, session_id):
    return db.execute("SELECT * FROM sessions WHERE id=?", (session_id,)).fetchone()


def _finish(db, now, session_id, state, reason):
    with db:
        s = get_session(db, session_id)
        db.execute("UPDATE sessions SET state=?, stop_reason=?, ended_at=? WHERE id=?", (state, reason, now, session_id))
        audit(db, now, s["user_id"], f"session_{state}", s["project_id"], app=s["app_id"], reason=reason, charged_paise=s["charged_paise"])


def launch(db, providers, now, user_id, app_id, project_id=None):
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
    provider = pick_provider(providers, app["gpu_class"])
    if not provider:
        raise GateError("no_capacity", 503)

    session_id = uuid.uuid4().hex
    # Row first, node second: a crash between the two leaves a row the next tick cleans up, never an untracked node.
    with db:
        db.execute(
            "INSERT INTO sessions(id, user_id, app_id, project_id, provider, state, rate_paise_per_hour, created_at, last_seen_at) "
            "VALUES(?, ?, ?, ?, ?, 'starting', ?, ?, ?)",
            (session_id, user_id, app_id, project_id, provider.name, rate, now, now),
        )
    try:
        node_id = provider.create_node(session_id, app["gpu_class"])
    except Exception as e:
        _finish(db, now, session_id, "failed", "provider_error")
        raise GateError("no_capacity", 503) from e
    with db:
        db.execute("UPDATE sessions SET node_id=? WHERE id=?", (node_id, session_id))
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
    """Final charge, save-and-destroy the node, then mark stopped. If the provider call fails the session
    stays live and the next tick retries, so a node is never forgotten while it still costs money."""
    if s["state"] == "running":
        _charge(db, now, s)
    provider = _provider(providers, s["provider"])
    if provider and s["node_id"]:
        provider.stop_node(s["node_id"])
        provider.destroy_node(s["node_id"])
    _finish(db, now, s["id"], "stopped", reason)


def _tick_one(db, providers, now, s):
    provider = _provider(providers, s["provider"])
    if not s["node_id"]:  # the API died between writing the row and creating the node
        node = next((n for n in provider.list_nodes() if n["name"] == s["id"]), None) if provider else None
        if not node:
            return _finish(db, now, s["id"], "failed", "launch_interrupted")
        with db:
            db.execute("UPDATE sessions SET node_id=? WHERE id=?", (node["id"], s["id"]))
        s = get_session(db, s["id"])

    status = provider.status(s["node_id"])
    if status["state"] in ("failed", "gone"):
        # No final charge: we cannot tell when the node died (it may have been during our own outage),
        # so the user pays only up to the last tick that saw it alive.
        provider.destroy_node(s["node_id"])
        # shortcut: a node that fails the health gate ends the launch, replace it and retry automatically later.
        return _finish(db, now, s["id"], "failed", "node_failed")

    if s["state"] == "starting":
        if status["state"] == "ready":  # billing starts only when the user can actually use the app
            with db:
                db.execute("UPDATE sessions SET state='running', started_at=? WHERE id=?", (now, s["id"]))
        return
    if _charge(db, now, s) <= 0:
        return stop(db, providers, now, get_session(db, s["id"]), "balance")
    if over_limit(db, s["user_id"], now):
        return stop(db, providers, now, get_session(db, s["id"]), "limit")
    if status["gpu_busy"]:  # never cut off an export or render in progress
        return
    if status["idle_seconds"] >= IDLE_LIMIT_S:
        return stop(db, providers, now, get_session(db, s["id"]), "idle")
    if now - (s["last_seen_at"] or now) >= RECONNECT_GRACE_S:
        return stop(db, providers, now, get_session(db, s["id"]), "disconnected")


def tick(db, providers, now):
    """Run every minute: advance launches, meter running sessions, stop on zero balance or idle, destroy orphans."""
    for s in db.execute(f"SELECT * FROM sessions WHERE {ACTIVE_SQL}").fetchall():
        try:
            _tick_one(db, providers, now, s)
        except Exception:
            log.exception("tick failed for session %s", s["id"])
    live = {r[0] for r in db.execute(f"SELECT id FROM sessions WHERE {ACTIVE_SQL}")}
    for provider in providers:
        for node in provider.list_nodes():
            if node["name"] not in live:
                log.warning("destroying orphan node %s on %s", node["id"], provider.name)
                provider.destroy_node(node["id"])


def view(db, providers, s):
    """Session as the desktop app sees it."""
    out = {k: s[k] for k in ("id", "app_id", "project_id", "provider", "state", "stop_reason", "rate_paise_per_hour",
                             "charged_paise", "created_at", "started_at", "ended_at")}
    out["minutes_left"] = balance(db, s["user_id"]) * 60 // s["rate_paise_per_hour"]
    provider = _provider(providers, s["provider"])
    status = provider.status(s["node_id"]) if s["state"] in ("starting", "running") and s["node_id"] and provider else None
    out["step"] = status["state"] if status else None
    out["idle_seconds"] = status["idle_seconds"] if status and status["state"] == "ready" else None
    out["metrics"] = status.get("metrics") if status else None
    return out
