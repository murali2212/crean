"""The user's rights under the Digital Personal Data Protection Act, 2023, on the server side:
consent per purpose (s.6), age (s.9), access (s.11), correction (s.12), complaints (s.13),
nominee (s.14), erasure of inactive accounts (s.8(7)) and keeping data in India (s.16).

shortcut: legal review. Periods below (inactivity, complaint deadline) are our choices made to be on the
safe side; a lawyer must confirm them against the DPDP Rules in force at launch.
"""
import json
import time
import uuid

from . import core, privacy

# Each purpose is asked for separately. Only "service" is needed to use the app; the others are optional,
# off until the user turns them on, and can be turned off as easily as on.
PURPOSES = {
    "service": "Run your account: sign-in, cloud drive, cloud apps, billing and security notices",
    "marketing_email": "Emails about new apps, offers and tips",
    "product_analytics": "Anonymous usage statistics to improve the app",
}
REQUIRED = {"service"}

INACTIVE_DAYS = 3 * 365  # an account unused this long is erased, after a warning
WARN_BEFORE_S = 48 * 3600  # the warning goes out at least 48 hours before erasure
GRIEVANCE_DAYS = 30  # we commit to answer a privacy complaint within this many days
DATA_REGION = "ap-south-1"  # Mumbai: personal data is stored in India

# Who processes personal data for us, shown in the policy and in "Download my data".
PROCESSORS = [
    {"name": "Amazon Web Services (Mumbai)", "for": "Storing your files; email delivery; cloud machines", "where": "India"},
    {"name": "GPU cloud providers in India (for example IBEE)", "for": "The cloud machine your app runs on, during a session", "where": "India"},
    {"name": "Razorpay", "for": "Payments. We never see your UPI or card details", "where": "India"},
    {"name": "Supabase", "for": "Sign-in (your email address)", "where": "As configured; region to be set to India (Mumbai) before launch"},
]


class RightsError(Exception):
    def __init__(self, code, status=422):
        super().__init__(code)
        self.code, self.status = code, status


# ---- consent per purpose (s.6) ---------------------------------------------------------------

def set_consent(db, now, user_id, purpose, granted, version):
    if purpose not in PURPOSES:
        raise RightsError("unknown_purpose")
    if purpose in REQUIRED and not granted:
        # Withdrawing consent for the service itself means closing the account: Delete My Account.
        raise RightsError("withdraw_by_deleting_account")
    with db:
        db.execute("INSERT INTO consent_log(user_id, purpose, granted, policy_version, at) VALUES(?, ?, ?, ?, ?)",
                   (user_id, purpose, 1 if granted else 0, version, now))
        core.audit(db, now, user_id, "consent_changed", purpose=purpose, granted=bool(granted))


def consents(db, user_id):
    """Current state of every purpose: the latest entry in the log, or off when never asked."""
    out = {p: False for p in PURPOSES}
    for r in db.execute("SELECT purpose, granted FROM consent_log WHERE user_id=? ORDER BY id", (user_id,)):
        out[r["purpose"]] = bool(r["granted"])
    return out


def allowed(db, user_id, purpose):
    """Ask before any optional processing (marketing email, analytics). False unless the user said yes."""
    return consents(db, user_id).get(purpose, False)


# ---- correction (s.12) -----------------------------------------------------------------------

def set_display_name(db, now, user_id, name):
    name = " ".join(name.split())
    if not 1 <= len(name) <= 80:
        raise RightsError("bad_name")
    with db:
        db.execute("UPDATE users SET display_name=? WHERE id=?", (name, user_id))
        core.audit(db, now, user_id, "profile_corrected", field="name")


def change_email(db, now, user_id, new_email):
    """Called after the new address has proved itself with a sign-in code."""
    if db.execute("SELECT 1 FROM users WHERE email=? AND id<>?", (new_email, user_id)).fetchone():
        raise RightsError("email_taken", 409)
    with db:
        db.execute("UPDATE users SET email=? WHERE id=?", (new_email, user_id))
        core.audit(db, now, user_id, "profile_corrected", field="email")


# ---- nominee (s.14) --------------------------------------------------------------------------

def set_nominee(db, now, user_id, name, email, relation):
    with db:
        db.execute("INSERT INTO nominees(user_id, name, email, relation, updated_at) VALUES(?, ?, ?, ?, ?) "
                   "ON CONFLICT(user_id) DO UPDATE SET name=excluded.name, email=excluded.email, relation=excluded.relation, updated_at=excluded.updated_at",
                   (user_id, name.strip(), email.strip().lower(), relation.strip(), now))
        core.audit(db, now, user_id, "nominee_set")


def nominee(db, user_id):
    r = db.execute("SELECT name, email, relation, updated_at FROM nominees WHERE user_id=?", (user_id,)).fetchone()
    return dict(r) if r else None


def remove_nominee(db, now, user_id):
    with db:
        db.execute("DELETE FROM nominees WHERE user_id=?", (user_id,))
        core.audit(db, now, user_id, "nominee_removed")


# ---- complaints (s.13) -----------------------------------------------------------------------

def file_grievance(db, now, user_id, topic, message):
    gid = f"PG-{time.strftime('%Y%m%d', time.gmtime(now))}-{uuid.uuid4().hex[:5].upper()}"
    with db:
        db.execute("INSERT INTO grievances(id, user_id, created_at, topic, message, status, due_at) VALUES(?, ?, ?, ?, ?, 'open', ?)",
                   (gid, user_id, now, topic.strip(), message.strip(), now + GRIEVANCE_DAYS * 86400))
        core.audit(db, now, user_id, "grievance_filed", ticket=gid)
    return gid


def grievances(db, user_id):
    return [dict(r) for r in db.execute("SELECT id, created_at, topic, message, status, due_at, answer, answered_at FROM grievances "
                                        "WHERE user_id=? ORDER BY created_at DESC", (user_id,))]


def answer_grievance(db, now, gid, answer, notifier):
    row = db.execute("SELECT g.user_id, u.email FROM grievances g JOIN users u ON u.id=g.user_id WHERE g.id=?", (gid,)).fetchone()
    if not row:
        raise RightsError("unknown_ticket", 404)
    with db:
        db.execute("UPDATE grievances SET status='answered', answer=?, answered_at=? WHERE id=?", (answer.strip(), now, gid))
        db.execute("INSERT INTO notices(user_id, created_at, kind, title, body) VALUES(?, ?, 'account', ?, ?)",
                   (row["user_id"], now, f"Answer to your privacy complaint {gid}", answer.strip()))
    notifier.send(row["email"], f"Answer to your privacy complaint {gid}", answer.strip())


def overdue_grievances(db, now):
    return [dict(r) for r in db.execute("SELECT id, created_at, due_at FROM grievances WHERE status='open' AND due_at < ?", (now,))]


# ---- access: download my data (s.11) ---------------------------------------------------------

def export(db, user_id, drive):
    """Everything we hold about the user, what we do with it, and who else processes it."""
    def rows(sql, *args):
        return [dict(r) for r in db.execute(sql, args)]

    user = dict(db.execute("SELECT email, display_name, created_at, consented_at, policy_version, adult_confirmed_at, last_active_at "
                           "FROM users WHERE id=?", (user_id,)).fetchone())
    files = drive.search("", "", limit=100000) if hasattr(drive, "search") else []
    return {
        "generated_at": time.time(),
        "about": "Personal data held about you, why we process it, and who processes it for us (DPDP Act, section 11).",
        "profile": user,
        "consents": {"current": consents(db, user_id), "history": rows("SELECT purpose, granted, policy_version, at FROM consent_log WHERE user_id=? ORDER BY id", user_id)},
        "purposes": PURPOSES,
        "files": [{"path": f["path"], "size": f["size"], "modified": f["modified"]} for f in files],
        "projects": rows("SELECT name, app_id, created_at, updated_at, last_opened_at, deleted_at FROM projects WHERE user_id=?", user_id),
        "sessions": rows("SELECT app_id, state, stop_reason, rate_paise_per_hour, charged_paise, created_at, started_at, ended_at FROM sessions WHERE user_id=?", user_id),
        "renders": rows("SELECT name, state, frames_total, frames_done, charged_paise, created_at, ended_at FROM renders WHERE user_id=?", user_id),
        "payments": rows("SELECT id, amount_paise, provider, status, created_at, paid_at FROM payments WHERE user_id=?", user_id),
        "ledger": rows("SELECT amount_paise, kind, created_at FROM ledger WHERE user_id=? ORDER BY id", user_id),
        "settings": core.get_settings(db, user_id),
        "activity": rows("SELECT at, event, detail FROM audit_log WHERE user_id=? ORDER BY id", user_id),
        "nominee": nominee(db, user_id),
        "complaints": grievances(db, user_id),
        "processors": PROCESSORS,
        "stored_in": "India (AWS Mumbai, ap-south-1)",
    }


# ---- erasure when the purpose has ended: inactive accounts (s.8(7)) ----------------------------

def touch(db, now, user_id):
    """Mark the account as in use (at most once an hour) and cancel any pending inactivity warning."""
    row = db.execute("SELECT last_active_at FROM users WHERE id=?", (user_id,)).fetchone()
    if row and row["last_active_at"] and now - row["last_active_at"] < 3600:
        return
    with db:
        db.execute("UPDATE users SET last_active_at=?, inactive_warned_at=NULL WHERE id=?", (now, user_id))


def sweep_inactive(db, now, notifier, root_of):
    """Warn accounts approaching the inactivity limit, and erase those warned at least 48 hours ago."""
    limit = INACTIVE_DAYS * 86400
    warned, erased = 0, 0
    for u in db.execute("SELECT id, email, last_active_at, created_at, inactive_warned_at FROM users WHERE deleted_at IS NULL").fetchall():
        last = u["last_active_at"] or u["created_at"]
        if now - last < limit - WARN_BEFORE_S:
            continue
        if u["inactive_warned_at"] is None:
            body = ("You have not used your account for a long time. To protect your privacy we will delete it, with all its "
                    "files and data, in 48 hours. Unused credits will be lost. To keep it, just open the app before then.")
            with db:
                db.execute("UPDATE users SET inactive_warned_at=? WHERE id=?", (now, u["id"]))
                db.execute("INSERT INTO notices(user_id, created_at, kind, title, body) VALUES(?, ?, 'account', ?, ?)",
                           (u["id"], now, "Your account will be deleted in 48 hours", body))
            notifier.send(u["email"], "Your account will be deleted in 48 hours", body)
            warned += 1
        elif now - u["inactive_warned_at"] >= WARN_BEFORE_S and now - last >= limit:
            privacy.erase_account(db, now, u["id"], root_of(u["id"]))
            erased += 1
    return {"warned": warned, "erased": erased}


def region_ok(region):
    return (region or DATA_REGION) == DATA_REGION


def dumps(x):
    return json.dumps(x, default=str)
