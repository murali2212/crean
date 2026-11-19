"""Digital Personal Data Protection Act, 2023 (India) duties that live in the control plane:
consent records, erasure of an account everywhere, and personal data breach notices.

What stays after erasure: payment and usage amounts with dates (the ledger and session totals), linked
only to an anonymous id. Tax and accounting law requires keeping these; they hold no email, files,
IP address or project names. Everything else about the user is deleted.

shortcut: legal review. The texts, the retention period and the Board report format must be checked by
a lawyer against the DPDP Rules before launch.
"""
import hashlib
import logging
import time
import uuid
from pathlib import Path
from typing import Protocol

log = logging.getLogger("control")

POLICY_VERSION = "2026-11-19"


def email_hash(email):
    return hashlib.sha256(email.strip().lower().encode()).hexdigest()


def erased_at(db, email):
    """When an account with this email was erased, so sign-in tokens issued before then stop working."""
    row = db.execute("SELECT at FROM erasures WHERE email_hash=?", (email_hash(email),)).fetchone()
    return row["at"] if row else None


def record_consent(db, now, user_id, version):
    with db:
        db.execute("UPDATE users SET consented_at=?, policy_version=? WHERE id=?", (now, version, user_id))


# ---- right to erasure ------------------------------------------------------------------------

def erase_account(db, now, user_id, drive, signin=None, access_token=None):
    """Delete everything about the user. Call only after any running session has been stopped."""
    email = db.execute("SELECT email FROM users WHERE id=?", (user_id,)).fetchone()["email"]
    drive.erase_all()  # files, trash and temp files
    with db:
        # Only a one-way hash of the email stays, so tokens issued before the erasure are refused.
        db.execute("INSERT OR REPLACE INTO erasures(email_hash, at) VALUES(?, ?)", (email_hash(email), now))
        for table in ("projects", "renders", "trash", "settings", "audit_log", "notices", "grievances", "nominees"):
            db.execute(f"DELETE FROM {table} WHERE user_id=?", (user_id,))
        db.execute("DELETE FROM nodes WHERE session_id IN (SELECT id FROM sessions WHERE user_id=?)", (user_id,))
        # Keep only what billing records need: app, rate, amounts, times. Nothing that identifies the person.
        db.execute("UPDATE sessions SET project_id=NULL, open_path=NULL, client_ip=NULL, pair_pin=NULL, node_token_hash=NULL WHERE user_id=?", (user_id,))
        db.execute("UPDATE payments SET checkout_url=NULL WHERE user_id=?", (user_id,))
        # The consent log stays, tied only to the anonymous id, as proof of what was agreed and withdrawn.
        db.execute("INSERT INTO consent_log(user_id, purpose, granted, policy_version, at) VALUES(?, 'service', 0, NULL, ?)", (user_id, now))
        db.execute("UPDATE users SET email=?, deleted_at=?, consented_at=NULL, display_name=NULL, adult_confirmed_at=NULL WHERE id=?",
                   (f"erased-{uuid.uuid4().hex}@erased.invalid", now, user_id))
    if signin is not None:
        try:
            signin.delete_user(access_token)
        except Exception:
            # The account is already unusable here; a failed provider call is logged for a retry, never silently dropped.
            log.exception("sign-in provider could not delete user %s; retry by hand", user_id)
            return False
    return True


# ---- personal data breach --------------------------------------------------------------------

class Notifier(Protocol):
    def send(self, email: str, subject: str, body: str) -> None: ...


class LogNotifier:
    """Development: records what would be emailed, without the address, and sends nothing."""

    def __init__(self):
        self.sent: list[tuple[str, str]] = []

    def send(self, email, subject, body):
        self.sent.append((email, subject))
        log.warning("email not sent (development): %s", subject)


class SesNotifier:
    """Amazon SES in Mumbai. CONTROL_NOTIFY_FROM must be a verified sender."""

    def __init__(self, sender, region="ap-south-1", ses=None):
        if ses is None:
            import boto3
            ses = boto3.client("ses", region_name=region)
        self.ses, self.sender = ses, sender

    def send(self, email, subject, body):
        self.ses.send_email(Source=self.sender, Destination={"ToAddresses": [email]},
                            Message={"Subject": {"Data": subject}, "Body": {"Text": {"Data": body}}})


def notifier_from_env():
    import os
    sender = os.getenv("CONTROL_NOTIFY_FROM")
    return SesNotifier(sender, os.getenv("AWS_REGION", "ap-south-1")) if sender else LogNotifier()


def report_breach(db, now, notifier, reports_dir, description, data_affected, measures, contact, occurred_at=None, user_ids=None):
    """Tell every affected user (in the app and by email) and prepare the report for the Data Protection Board.
    `user_ids` None means every account."""
    breach_id = f"breach-{time.strftime('%Y%m%d', time.gmtime(now))}-{uuid.uuid4().hex[:6]}"
    users = db.execute("SELECT id, email FROM users WHERE deleted_at IS NULL").fetchall()
    if user_ids is not None:
        wanted = set(user_ids)
        users = [u for u in users if u["id"] in wanted]
    title = "Important: a security incident affected your data"
    body = (f"{description}\n\nData affected: {data_affected}\n\nWhat we have done and what you can do: {measures}\n\n"
            f"Questions or complaints: {contact}")
    failed = 0
    with db:
        for u in users:
            db.execute("INSERT INTO notices(user_id, created_at, kind, title, body) VALUES(?, ?, 'breach', ?, ?)", (u["id"], now, title, body))
    for u in users:
        try:
            notifier.send(u["email"], title, body)
        except Exception:
            failed += 1
            log.exception("breach email failed for user %s", u["id"])
    report = _board_report(breach_id, now, occurred_at, description, data_affected, measures, contact, len(users), failed)
    reports_dir = Path(reports_dir)
    reports_dir.mkdir(parents=True, exist_ok=True)
    path = reports_dir / f"{breach_id}.md"
    path.write_text(report, encoding="utf-8")
    with db:
        db.execute("INSERT INTO breaches(id, reported_at, occurred_at, description, data_affected, measures, users_affected, board_report) "
                   "VALUES(?, ?, ?, ?, ?, ?, ?, ?)", (breach_id, now, occurred_at, description, data_affected, measures, len(users), str(path)))
    return {"id": breach_id, "users_notified": len(users), "emails_failed": failed, "board_report": str(path)}


def _when(t):
    return time.strftime("%Y-%m-%d %H:%M UTC", time.gmtime(t)) if t else "not yet known"


def _board_report(breach_id, now, occurred_at, description, data_affected, measures, contact, users, failed):
    deadline = _when(now + 72 * 3600)
    return f"""# Personal data breach intimation: {breach_id}

To be filed with the Data Protection Board of India. Send the first intimation without delay, and the
detailed report within 72 hours of becoming aware (by {deadline}), as the DPDP Rules require.
Check the form and channel the Board currently prescribes before filing.

| Item | Detail |
|---|---|
| Became aware | {_when(now)} |
| Breach occurred | {_when(occurred_at)} |
| Description, nature and extent | {description} |
| Personal data affected | {data_affected} |
| Data principals affected | {users} accounts |
| Users notified | in the app: {users}; email failures: {failed} |
| Measures taken and safety steps for users | {measures} |
| Contact for questions | {contact} |

Facts not yet known at the time of this report must be added to the detailed report as they are established.
"""


def notices(db, user_id):
    return [dict(r) for r in db.execute("SELECT id, created_at, kind, title, body FROM notices WHERE user_id=? AND read_at IS NULL ORDER BY id DESC", (user_id,))]


def read_notice(db, now, user_id, notice_id):
    with db:
        db.execute("UPDATE notices SET read_at=? WHERE id=? AND user_id=?", (now, notice_id, user_id))
