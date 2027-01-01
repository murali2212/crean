"""HTTP surface of the control plane. Run with: uvicorn control.app:create_app --factory"""
import asyncio
import logging
import os
import secrets
import time
import uuid
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import Depends, FastAPI, HTTPException, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import HTMLResponse, JSONResponse, RedirectResponse
from pydantic import BaseModel, Field

from . import auth, catalog, core, drive, nodes, payments, privacy, rights, s3drive, storage_creds, work
from .providers.mock import MockProvider

log = logging.getLogger("control")
PAGE = ("<!doctype html><meta charset=utf-8><meta name=viewport content='width=device-width'><title>{title}</title>"
        "<style>body{{font:16px system-ui;background:#E7E1D8;color:#1C1B1A;display:grid;place-items:center;min-height:100vh;margin:0}}"
        "main{{background:#FBFAF7;border-radius:28px;padding:32px;max-width:420px}}button{{height:44px;padding:0 20px;border-radius:999px;"
        "border:0;background:#1C1B1A;color:#FBFAF7;font:600 15px system-ui;cursor:pointer;margin-top:16px}}</style>"
        "<main><h1 style='font-weight:600;font-size:24px;margin:0 0 8px'>{title}</h1><p>{body}</p></main>")
Name = Field(min_length=1, max_length=200)
DrivePath = Field(max_length=1000)


class TopUp(BaseModel):
    amount_paise: int
    idem_key: str = Field(min_length=8, max_length=64)


class Launch(BaseModel):
    app_id: str = Field(max_length=32)
    project_id: str | None = Field(default=None, max_length=32)
    open_path: str | None = Field(default=None, max_length=1000)  # "Open in cloud" on a drive file


class Checkout(BaseModel):
    amount_paise: int


class Email(BaseModel):
    email: str = Field(min_length=3, max_length=254, pattern=r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


class Code(Email):
    code: str = Field(min_length=4, max_length=10)
    consent: bool = False  # the user ticked "I agree to the Privacy Policy"
    policy_version: str = Field(default="", max_length=20)
    adult: bool = False  # confirmed 18 or older (DPDP Act s.9)
    marketing_email: bool = False  # optional purposes, off unless ticked (s.6: no bundled consent)
    product_analytics: bool = False


class Consent(BaseModel):
    purpose: str = Field(max_length=40)
    granted: bool
    policy_version: str = Field(default="", max_length=20)


class Profile(BaseModel):
    display_name: str = Field(min_length=1, max_length=80)


class NewEmail(BaseModel):
    email: str = Field(min_length=3, max_length=254, pattern=r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
    code: str = Field(min_length=4, max_length=10)


class Nominee(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    email: str = Field(min_length=3, max_length=254, pattern=r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
    relation: str = Field(min_length=1, max_length=60)


class Grievance(BaseModel):
    topic: str = Field(min_length=3, max_length=120)
    message: str = Field(min_length=10, max_length=5000)


class Answer(BaseModel):
    answer: str = Field(min_length=3, max_length=5000)


class DeleteAccount(BaseModel):
    confirm: str = Field(max_length=20)  # the user types DELETE


class Breach(BaseModel):
    description: str = Field(min_length=10, max_length=5000)
    data_affected: str = Field(min_length=3, max_length=2000)
    measures: str = Field(min_length=10, max_length=5000)
    contact: str = Field(min_length=3, max_length=500)
    occurred_at: float | None = None
    user_ids: list[str] | None = None  # None: every account


class StripQuery(logging.Filter):
    """Access logs keep the path only. Query strings can carry a sign-in token (file links)."""

    def filter(self, record):
        if isinstance(record.args, tuple) and len(record.args) >= 3 and isinstance(record.args[2], str):
            record.args = (*record.args[:2], record.args[2].split("?")[0], *record.args[3:])
        return True


class Refresh(BaseModel):
    refresh_token: str = Field(min_length=8, max_length=2000)


class NewProject(BaseModel):
    name: str = Name
    app_id: str = Field(max_length=32)


class Rename(BaseModel):
    name: str = Name


class AppChoice(BaseModel):
    app_id: str = Field(max_length=32)


class PathBody(BaseModel):
    path: str = DrivePath


class MoveBody(BaseModel):
    src: str = DrivePath
    dst: str = DrivePath


class Undo(BaseModel):
    entry: str = Field(min_length=1, max_length=300)


class NewRender(BaseModel):
    project_id: str = Field(max_length=32)
    name: str = Name
    frame_start: int
    frame_end: int


def drive_factory(storage=None):
    """Where user files live: the S3 bucket named in CONTROL_S3_BUCKET, else local disk under CONTROL_STORAGE."""
    bucket = os.getenv("CONTROL_S3_BUCKET") if storage is None else None
    if bucket:
        s3, prefix = s3drive.client(), os.getenv("CONTROL_S3_PREFIX", "drive/")
        log.info("drive: s3 bucket %s", bucket)
        return lambda user_id: s3drive.S3Drive(s3, bucket, f"{prefix}{user_id}/")
    base = Path(storage or os.getenv("CONTROL_STORAGE", "storage"))
    return lambda user_id: drive.LocalDrive(base / user_id)


def providers_from_env(dev, public_url):
    kinds = [k.strip() for k in os.getenv("CONTROL_PROVIDERS", "mock" if dev else "").split(",") if k.strip()]
    out = []
    for kind in kinds:
        if kind == "mock":
            out += [MockProvider("mock-a", price=1500, latency_ms=18), MockProvider("mock-b", price=2800, latency_ms=25)]
        elif kind == "aws":
            from .providers.aws import AwsProvider
            out.append(AwsProvider(os.getenv("AWS_REGION", "ap-south-1"), os.environ["CONTROL_AWS_NODE_AMI"], public_url, os.getenv("CONTROL_AWS_SUBNET")))
        elif kind == "owned":
            from .providers.owned import OwnedProvider
            classes = [c.strip() for c in os.getenv("CONTROL_OWNED_GPU_CLASSES", "gpu-16").split(",") if c.strip()]
            out.append(OwnedProvider(os.environ["CONTROL_OWNED_HOST"], public_url, os.environ["CONTROL_OWNED_SUNSHINE_PASSWORD"],
                                     classes, os.getenv("CONTROL_OWNED_SSH_KEY")))
        else:
            raise RuntimeError(f"unknown provider {kind} in CONTROL_PROVIDERS")
    if not out:
        raise RuntimeError("No GPU provider configured. Set CONTROL_PROVIDERS (mock, aws, owned).")
    return out


def create_app(env=None, db_path=None, providers=None, tick_seconds=None, storage=None, creds_issuer=None,
               payments_provider=None, auth_provider=None, notifier=None):
    env = env or os.getenv("CONTROL_ENV", "prod")
    dev = env == "dev"
    if tick_seconds is None:
        tick_seconds = float(os.getenv("CONTROL_TICK_SECONDS", "60"))
    public_url = os.getenv("CONTROL_PUBLIC_URL", "http://127.0.0.1:8787")
    if providers is None:
        providers = providers_from_env(dev, public_url)
    db = core.connect(db_path or os.getenv("CONTROL_DB", "control.db"))
    root_of = storage if callable(storage) else drive_factory(storage)
    storage_base = Path(storage) if isinstance(storage, (str, Path)) else Path(os.getenv("CONTROL_STORAGE", "storage"))
    creds = storage_creds.from_env(storage_base) if creds_issuer is None else creds_issuer
    pay = payments.from_env(env, public_url) if payments_provider is None else payments_provider
    signin = auth.from_env(env) if auth_provider is None else auth_provider
    notifier = privacy.notifier_from_env() if notifier is None else notifier
    reports_dir = Path(os.getenv("CONTROL_REPORTS", "reports"))
    logging.getLogger("uvicorn.access").addFilter(StripQuery())
    region = os.getenv("AWS_REGION") or os.getenv("AWS_DEFAULT_REGION")
    if os.getenv("CONTROL_S3_BUCKET") and not rights.region_ok(region):
        # DPDP Act s.16 and our privacy notice both say data stays in India.
        log.error("personal data would be stored in %s; the privacy notice promises India (%s)", region, rights.DATA_REGION)

    def drive_for_node(user_id):
        # Machines in the mock cloud mount nothing; real machines get short-lived keys for the user's folder.
        return creds.issue(user_id) if not all(getattr(p, "simulated", False) for p in providers) else core.simulated_drive(user_id)

    swept = {"at": 0.0}

    def tick_all():
        now = time.time()
        core.tick(db, providers, now, drive_for_node)
        work.tick_renders(db, now, simulate=dev)
        if now - swept["at"] >= 3600:  # inactive-account warnings and erasure, once an hour
            swept["at"] = now
            rights.sweep_inactive(db, now, notifier, root_of)

    @asynccontextmanager
    async def lifespan(app):
        core.seen(db, time.time())  # our own restart must not count against anyone's reconnect grace
        tick_all()  # clean up whatever a crash left behind

        async def meter():
            while True:
                await asyncio.sleep(tick_seconds)
                try:
                    tick_all()
                except Exception:
                    log.exception("tick failed")

        task = asyncio.create_task(meter()) if tick_seconds else None
        yield
        if task:
            task.cancel()

    app = FastAPI(lifespan=lifespan)
    app.state.tick = tick_all
    app.state.db = db
    app.add_middleware(CORSMiddleware, allow_origins=["http://localhost:5173"], allow_methods=["GET", "POST", "PUT"], allow_headers=["content-type", "authorization"])

    # Endpoints and dependencies are `async def` on purpose: everything touching the one SQLite connection
    # runs on the event loop, so there is no concurrent access. shortcut: revisit with a pool on Postgres.

    async def current_user(request: Request) -> str:
        if signin is None:  # CONTROL_AUTH=none, development only: one local user
            return core.ensure_user(db, time.time(), os.getenv("CONTROL_DEV_EMAIL", "dev@local"))
        header = request.headers.get("authorization", "")
        token = header[7:] if header.lower().startswith("bearer ") else request.query_params.get("token", "")
        try:
            claims = signin.verify(token)
        except auth.AuthError:
            raise HTTPException(401, "sign_in")
        email = claims["email"].lower()
        gone = privacy.erased_at(db, email)
        if gone and claims.get("iat", 0) <= gone:  # a token from before the account was erased
            raise HTTPException(401, "sign_in")
        request.state.token = token
        # Accounts are only ever created at sign-up (/auth/verify), with consent and the age check.
        row = db.execute("SELECT id FROM users WHERE email=? AND deleted_at IS NULL", (email,)).fetchone()
        if not row:
            raise HTTPException(401, "sign_in")
        rights.touch(db, time.time(), row["id"])
        return row["id"]

    User = Depends(current_user)

    @app.exception_handler(core.GateError)
    async def gate_error(request: Request, e: core.GateError):
        return JSONResponse({"error": e.code, **e.detail}, status_code=e.status)

    @app.exception_handler(drive.DriveError)
    async def drive_error(request: Request, e: drive.DriveError):
        return JSONResponse({"error": e.code}, status_code=e.status)

    @app.get("/health")
    async def health():
        return {"ok": True, "auth": signin.name if signin else "none", "payments": pay.name,
                "providers": [p.name for p in providers], "drive": type(creds).__name__}

    # ---- sign-in ---------------------------------------------------------------

    def no_auth():
        if signin is None:
            raise HTTPException(404, "sign-in is off in this development setup")

    @app.post("/auth/code")
    async def auth_code(body: Email):
        no_auth()
        try:
            signin.send_code(body.email.lower())
        except auth.AuthError as e:
            raise HTTPException(400, str(e))
        return {"ok": True}

    @app.post("/auth/verify")
    async def auth_verify(body: Code):
        no_auth()
        if not body.consent:  # DPDP Act: no account without consent to the privacy notice
            raise HTTPException(422, "consent_required")
        if not body.adult:  # s.9: no account for a child without verifiable parental consent, which we do not offer
            raise HTTPException(422, "adults_only")
        try:
            tokens = signin.verify_code(body.email.lower(), body.code.strip())
        except auth.AuthError:
            raise HTTPException(401, "bad_code")
        now = time.time()
        user_id = core.ensure_user(db, now, body.email.lower())
        version = body.policy_version or privacy.POLICY_VERSION
        privacy.record_consent(db, now, user_id, version)
        with db:
            db.execute("UPDATE users SET adult_confirmed_at=COALESCE(adult_confirmed_at, ?) WHERE id=?", (now, user_id))
        current = rights.consents(db, user_id)
        for purpose, granted in (("service", True), ("marketing_email", body.marketing_email), ("product_analytics", body.product_analytics)):
            if current[purpose] != granted or purpose == "service":
                rights.set_consent(db, now, user_id, purpose, granted, version)
        rights.touch(db, now, user_id)
        return tokens

    @app.post("/auth/refresh")
    async def auth_refresh(body: Refresh):
        no_auth()
        try:
            return signin.refresh(body.refresh_token)
        except auth.AuthError:
            raise HTTPException(401, "sign_in")

    # ---- node agent ------------------------------------------------------------

    @app.post("/agent/report")
    async def agent_report(request: Request, report: dict):
        header = request.headers.get("authorization", "")
        try:
            return nodes.agent_report(db, time.time(), header[7:] if header.lower().startswith("bearer ") else "", report, drive_for_node)
        except nodes.AgentAuthError:
            raise HTTPException(401)

    # ---- drive credentials for the desktop drive letter (rclone + WinFsp) ------

    @app.get("/drive/credentials")
    async def drive_credentials(user_id: str = User):
        return creds.issue(user_id)

    @app.get("/speedtest")
    async def speedtest(bytes: int = 1_000_000):
        return Response(os.urandom(max(1, min(bytes, 2_000_000))), media_type="application/octet-stream", headers={"cache-control": "no-store"})

    @app.post("/speedtest")
    async def speedtest_upload(request: Request):
        received = 0
        async for chunk in request.stream():
            received += len(chunk)
            if received > 2_000_000:
                raise HTTPException(413)
        return {"received": received}

    # ---- everything the shell needs, in one poll ------------------------------

    @app.get("/state")
    async def state(user_id: str = User):
        now, root = time.time(), root_of(user_id)
        core.seen(db, now, user_id)  # this poll doubles as the app's heartbeat
        email, display_name = db.execute("SELECT email, display_name FROM users WHERE id=?", (user_id,)).fetchone()
        s = db.execute("SELECT * FROM sessions WHERE user_id=? ORDER BY created_at DESC LIMIT 1", (user_id,)).fetchone()
        st = root.stats()
        return {
            "me": {"email": email, "name": display_name or email.split("@")[0], "balance_paise": core.balance(db, user_id),
                   "month_usage_paise": core.month_usage(db, user_id, now), "test_mode": dev,
                   "payments": pay.name, "signed_in": signin is not None,
                   "topup_amounts": core.TOPUP_AMOUNTS, "topup_min": core.TOPUP_MIN, "topup_max": core.TOPUP_MAX},
            "apps": catalog.APPS,
            "categories": catalog.CATEGORIES,
            "session": core.view(db, providers, s) if s else None,
            "projects": work.projects(db, root, user_id),
            "renders": [dict(r) for r in db.execute("SELECT * FROM renders WHERE user_id=? ORDER BY created_at DESC LIMIT 100", (user_id,))],
            "render_paise_per_frame": work.RENDER_PAISE_PER_FRAME,
            "storage": {"used_bytes": st["used"], "trash_bytes": st["trash"], "quota_bytes": drive.QUOTA_BYTES},
            "settings": core.get_settings(db, user_id),
            "notices": privacy.notices(db, user_id),
        }

    # ---- privacy (DPDP Act) ------------------------------------------------------

    @app.post("/account/delete")
    async def delete_account(body: DeleteAccount, request: Request, user_id: str = User):
        """Erase the account: stop any session, delete files, records and the sign-in account."""
        if body.confirm != "DELETE":
            raise HTTPException(422, "type_delete")
        now = time.time()
        live = db.execute(f"SELECT * FROM sessions WHERE user_id=? AND {core.ACTIVE_SQL}", (user_id,)).fetchone()
        if live:
            core.stop(db, providers, now, live, "account_deleted")
        complete = privacy.erase_account(db, now, user_id, root_of(user_id), signin, getattr(request.state, "token", None))
        log.info("account erased: %s", user_id)
        return {"ok": True, "provider_deleted": complete}

    @app.exception_handler(rights.RightsError)
    async def rights_error(request: Request, e: rights.RightsError):
        return JSONResponse({"error": e.code}, status_code=e.status)

    @app.get("/privacy")
    async def privacy_overview(user_id: str = User):
        return {"consents": rights.consents(db, user_id), "purposes": rights.PURPOSES, "required": sorted(rights.REQUIRED),
                "nominee": rights.nominee(db, user_id), "complaints": rights.grievances(db, user_id),
                "processors": rights.PROCESSORS, "complaint_days": rights.GRIEVANCE_DAYS, "inactive_days": rights.INACTIVE_DAYS}

    @app.post("/privacy/consents")
    async def change_consent(body: Consent, user_id: str = User):
        rights.set_consent(db, time.time(), user_id, body.purpose, body.granted, body.policy_version or privacy.POLICY_VERSION)
        return rights.consents(db, user_id)

    @app.get("/privacy/export")
    async def export_data(user_id: str = User):
        with db:
            core.audit(db, time.time(), user_id, "data_exported")
        return JSONResponse(rights.export(db, user_id, root_of(user_id)),
                            headers={"content-disposition": 'attachment; filename="my-data.json"'})

    @app.post("/privacy/profile")
    async def correct_profile(body: Profile, user_id: str = User):
        rights.set_display_name(db, time.time(), user_id, body.display_name)
        return {"ok": True}

    @app.post("/privacy/email")
    async def correct_email(body: NewEmail, user_id: str = User):
        """Change the sign-in email: the new address first proves itself with a code from /auth/code."""
        no_auth()
        try:
            tokens = signin.verify_code(body.email.lower(), body.code.strip())
        except auth.AuthError:
            raise HTTPException(401, "bad_code")
        rights.change_email(db, time.time(), user_id, body.email.lower())
        return tokens

    @app.get("/privacy/nominee")
    async def get_nominee(user_id: str = User):
        return rights.nominee(db, user_id)

    @app.post("/privacy/nominee")
    async def set_nominee(body: Nominee, user_id: str = User):
        rights.set_nominee(db, time.time(), user_id, body.name, body.email, body.relation)
        return rights.nominee(db, user_id)

    @app.post("/privacy/nominee/remove")
    async def remove_nominee(user_id: str = User):
        rights.remove_nominee(db, time.time(), user_id)
        return {"ok": True}

    @app.post("/privacy/complaints", status_code=201)
    async def file_complaint(body: Grievance, user_id: str = User):
        gid = rights.file_grievance(db, time.time(), user_id, body.topic, body.message)
        return {"id": gid, "due_days": rights.GRIEVANCE_DAYS}

    def require_admin(request: Request):
        admin = os.getenv("CONTROL_ADMIN_TOKEN")
        if not admin or not secrets.compare_digest(request.headers.get("x-admin-token", ""), admin):
            raise HTTPException(404)

    @app.get("/admin/complaints")
    async def open_complaints(request: Request):
        require_admin(request)
        return [dict(r) for r in db.execute("SELECT id, created_at, topic, message, status, due_at FROM grievances WHERE status='open' ORDER BY due_at")]

    @app.post("/admin/complaints/{gid}/answer")
    async def answer_complaint(gid: str, request: Request):
        require_admin(request)
        try:
            body = Answer.model_validate(await request.json())
        except Exception:
            raise HTTPException(422, "bad answer")
        rights.answer_grievance(db, time.time(), gid, body.answer, notifier)
        return {"ok": True}

    @app.post("/notices/{notice_id}/read")
    async def read_notice(notice_id: int, user_id: str = User):
        privacy.read_notice(db, time.time(), user_id, notice_id)
        return {"ok": True}

    @app.post("/admin/breach", status_code=201)
    async def report_breach(request: Request):
        """Operator only (CONTROL_ADMIN_TOKEN). Notifies affected users and prepares the Board report.
        The token is checked before the body, so without it the endpoint looks like it does not exist."""
        admin = os.getenv("CONTROL_ADMIN_TOKEN")
        if not admin or not secrets.compare_digest(request.headers.get("x-admin-token", ""), admin):
            raise HTTPException(404)
        try:
            body = Breach.model_validate(await request.json())
        except Exception:
            raise HTTPException(422, "bad breach report")
        return privacy.report_breach(db, time.time(), notifier, reports_dir, body.description, body.data_affected, body.measures,
                                     body.contact, body.occurred_at, body.user_ids)

    @app.get("/activity")
    async def activity(project_id: str | None = None, user_id: str = User):
        return core.activity(db, user_id, project_id)

    @app.post("/settings")
    async def save_settings(patch: dict, user_id: str = User):
        return core.save_settings(db, user_id, patch)

    # ---- wallet ----------------------------------------------------------------

    @app.get("/wallet")
    async def wallet(user_id: str = User):
        return {
            # The meter writes one row per tick; show one line per session or render instead.
            "ledger": [dict(r) for r in db.execute(
                "SELECT MAX(id) AS id, SUM(amount_paise) AS amount_paise, kind, ref, MAX(created_at) AS created_at FROM ledger "
                "WHERE user_id=? GROUP BY CASE WHEN ref IS NULL THEN 'row:' || id ELSE kind || ':' || ref END "
                "ORDER BY id DESC LIMIT 300", (user_id,))],
            "sessions": [dict(r) for r in db.execute(
                "SELECT id, app_id, project_id, state, stop_reason, rate_paise_per_hour, charged_paise, started_at, ended_at "
                "FROM sessions WHERE user_id=? AND started_at IS NOT NULL ORDER BY created_at DESC LIMIT 100", (user_id,))],
        }

    @app.post("/wallet/checkout", status_code=201)
    async def checkout(body: Checkout, user_id: str = User):
        """Start a top-up. The returned page is the payment provider's; credit arrives later by webhook."""
        if not (core.TOPUP_MIN <= body.amount_paise <= core.TOPUP_MAX and body.amount_paise % 100 == 0):
            raise HTTPException(422, "amount out of range")
        ref = f"pay_{uuid.uuid4().hex[:20]}"
        email = db.execute("SELECT email FROM users WHERE id=?", (user_id,)).fetchone()[0]
        c = pay.create_checkout(ref, body.amount_paise, email, f"{public_url}/pay/return/{ref}")
        with db:
            db.execute("INSERT INTO payments(id, user_id, amount_paise, provider, provider_ref, status, checkout_url, created_at) "
                       "VALUES(?, ?, ?, ?, ?, 'created', ?, ?)", (ref, user_id, body.amount_paise, pay.name, c["provider_ref"], c["checkout_url"], time.time()))
        return {"id": ref, "checkout_url": c["checkout_url"]}

    @app.get("/wallet/checkout/{ref}")
    async def checkout_status(ref: str, user_id: str = User):
        row = db.execute("SELECT id, amount_paise, status, created_at, paid_at FROM payments WHERE id=? AND user_id=?", (ref, user_id)).fetchone()
        if not row:
            raise HTTPException(404)
        return {**dict(row), "balance_paise": core.balance(db, user_id)}

    def apply_payment(event):
        """Credit a verified payment once. The amount must match what the checkout asked for."""
        row = db.execute("SELECT * FROM payments WHERE id=?", (event["ref"],)).fetchone()
        if not row or row["amount_paise"] != event["amount_paise"]:
            log.error("payment event does not match a checkout: %s", event)
            return False
        now = time.time()
        applied = core.credit(db, now, row["user_id"], row["amount_paise"], "topup", f"pay:{pay.name}:{event['payment_id']}")
        with db:
            db.execute("UPDATE payments SET status='paid', paid_at=COALESCE(paid_at, ?) WHERE id=?", (now, row["id"]))
        return applied

    @app.post("/pay/{provider}/webhook")
    async def payment_webhook(provider: str, request: Request):
        if provider != pay.name:
            raise HTTPException(404)
        body = await request.body()
        try:
            event = pay.parse_webhook(body, request.headers.get("x-razorpay-signature") or request.headers.get("x-signature", ""))
        except payments.InvalidSignature:
            raise HTTPException(400, "bad signature")
        if event:
            apply_payment(event)
        return {"ok": True}

    @app.get("/pay/return/{ref}", response_class=HTMLResponse)
    async def payment_return(ref: str):
        return PAGE.format(title="Payment received", body="You can close this page and go back to the app. Credits appear as soon as the payment is confirmed.")

    @app.get("/pay/mock/{ref}", response_class=HTMLResponse)
    async def mock_checkout(ref: str):
        if pay.name != "mock":
            raise HTTPException(404)
        row = db.execute("SELECT amount_paise, status FROM payments WHERE id=?", (ref,)).fetchone()
        if not row:
            raise HTTPException(404)
        if row["status"] == "paid":
            return PAGE.format(title="Already paid", body="This test payment is complete. You can close this page.")
        return PAGE.format(title=f"Test payment · ₹{row['amount_paise'] / 100:,.2f}",
                           body=f'This is the test checkout. No money moves. <form method="post" action="/pay/mock/{ref}/pay"><button>Pay with UPI (test)</button></form>')

    @app.post("/pay/mock/{ref}/pay")
    async def mock_pay(ref: str):
        if pay.name != "mock":
            raise HTTPException(404)
        row = db.execute("SELECT amount_paise FROM payments WHERE id=?", (ref,)).fetchone()
        if not row:
            raise HTTPException(404)
        body = pay.paid_event(ref, row["amount_paise"])
        event = pay.parse_webhook(body, pay.sign(body))  # same signature check as a real webhook
        apply_payment(event)
        return RedirectResponse(f"/pay/return/{ref}", status_code=303)

    @app.post("/wallet/topup")
    async def topup(body: TopUp, user_id: str = User):
        # Dev stand-in for the payment webhook. Real credit only ever comes from a signature-verified webhook.
        if not dev:
            raise HTTPException(404)
        if not (core.TOPUP_MIN <= body.amount_paise <= core.TOPUP_MAX and body.amount_paise % 100 == 0):
            raise HTTPException(422, "amount out of range")
        applied = core.credit(db, time.time(), user_id, body.amount_paise, "topup", f"topup:{user_id}:{body.idem_key}")
        return {"applied": applied, "balance_paise": core.balance(db, user_id)}

    # ---- sessions --------------------------------------------------------------

    @app.post("/sessions", status_code=201)
    async def launch(body: Launch, user_id: str = User):
        open_path = None
        if body.open_path:
            open_path = drive.clean(body.open_path)
            if not root_of(user_id).exists(open_path):
                raise HTTPException(404, "file not found")
        session_id = core.launch(db, providers, time.time(), user_id, body.app_id, body.project_id, open_path)
        return core.view(db, providers, core.get_session(db, session_id))

    @app.get("/sessions/{session_id}/connect")
    async def stream_connect(session_id: str, request: Request, user_id: str = User):
        """Where the stream client connects, with the one-time pairing PIN on the first call only."""
        ip = request.headers.get("x-forwarded-for", "").split(",")[0].strip() or (request.client.host if request.client else "")
        return core.stream_connect(db, providers, time.time(), user_id, session_id, ip)

    @app.post("/sessions/{session_id}/stop")
    async def stop(session_id: str, user_id: str = User):
        s = core.get_session(db, session_id)
        if not s or s["user_id"] != user_id:
            raise HTTPException(404)
        if s["state"] in ("starting", "running"):
            core.stop(db, providers, time.time(), s, "user")
        return core.view(db, providers, core.get_session(db, session_id))

    # ---- projects --------------------------------------------------------------

    @app.post("/projects", status_code=201)
    async def create_project(body: NewProject, user_id: str = User):
        return {"id": work.create_project(db, root_of(user_id), time.time(), user_id, body.name, body.app_id)}

    @app.post("/projects/{project_id}/rename")
    async def rename_project(project_id: str, body: Rename, user_id: str = User):
        work.rename_project(db, root_of(user_id), time.time(), user_id, project_id, body.name)
        return {"ok": True}

    @app.post("/projects/{project_id}/duplicate", status_code=201)
    async def duplicate_project(project_id: str, user_id: str = User):
        return {"id": work.duplicate_project(db, root_of(user_id), time.time(), user_id, project_id)}

    @app.post("/projects/{project_id}/delete")
    async def delete_project(project_id: str, user_id: str = User):
        work.delete_project(db, root_of(user_id), time.time(), user_id, project_id)
        return {"ok": True}

    @app.post("/projects/{project_id}/restore")
    async def restore_project(project_id: str, user_id: str = User):
        work.restore_project(db, root_of(user_id), time.time(), user_id, project_id)
        return {"ok": True}

    @app.post("/projects/{project_id}/app")
    async def set_project_app(project_id: str, body: AppChoice, user_id: str = User):
        work.set_project_app(db, time.time(), user_id, project_id, body.app_id)
        return {"ok": True}

    # ---- drive -----------------------------------------------------------------

    def guard_project_folder(user_id, path):
        """Project folders are renamed and deleted from My Projects, so the project record never goes stale."""
        clean = path.replace("\\", "/").strip("/")
        if clean == "Projects" or db.execute("SELECT 1 FROM projects WHERE user_id=? AND folder=? AND deleted_at IS NULL", (user_id, clean)).fetchone():
            raise drive.DriveError(409, "project_folder")

    @app.get("/drive")
    async def drive_list(path: str = "", user_id: str = User):
        return root_of(user_id).listdir(path)

    @app.get("/drive/search")
    async def drive_search(q: str, path: str = "", user_id: str = User):
        return root_of(user_id).search(q[:100], path) if q.strip() else []

    @app.get("/drive/recent")
    async def drive_recent(path: str = "", user_id: str = User):
        return root_of(user_id).recent(path)

    @app.post("/drive/folder", status_code=201)
    async def drive_mkdir(body: PathBody, user_id: str = User):
        return root_of(user_id).mkdir(body.path)

    @app.put("/drive/file", status_code=201)
    async def drive_upload(request: Request, path: str, user_id: str = User):
        root = root_of(user_id)
        left = drive.QUOTA_BYTES - root.stats()["used"]
        if int(request.headers.get("content-length") or 0) > left:
            raise drive.DriveError(413, "quota_exceeded")
        saved = await root.save(path, request.stream(), left)
        with db:
            core.audit(db, time.time(), user_id, "file_uploaded", work.project_for_path(db, user_id, saved["path"]),
                       path=saved["path"], size=saved["size"])
        return saved

    @app.get("/drive/file")
    async def drive_download(path: str, inline: bool = False, user_id: str = User):
        # shortcut: no auth on downloads beyond the dev user. On S3 this answers with a 5-minute signed link.
        return root_of(user_id).download(path, inline)

    @app.post("/drive/move")
    async def drive_move(body: MoveBody, user_id: str = User):
        guard_project_folder(user_id, body.src)
        return root_of(user_id).move(body.src, body.dst)

    @app.post("/drive/delete")
    async def drive_delete(body: PathBody, user_id: str = User):
        guard_project_folder(user_id, body.path)
        entry = root_of(user_id).trash(body.path)
        with db:
            db.execute("INSERT INTO trash(user_id, entry, original, created_at) VALUES(?, ?, ?, ?)",
                       (user_id, entry, body.path.replace("\\", "/").strip("/"), time.time()))
        return {"ok": True, "undo": entry}

    @app.post("/drive/restore")
    async def drive_restore(body: Undo, user_id: str = User):
        row = db.execute("SELECT * FROM trash WHERE user_id=? AND entry=? AND project_id IS NULL", (user_id, body.entry)).fetchone()
        if not row:
            raise drive.DriveError(404, "not_found")
        restored = root_of(user_id).restore(row["entry"], row["original"])
        with db:
            db.execute("DELETE FROM trash WHERE user_id=? AND entry=?", (user_id, row["entry"]))
        return restored

    @app.post("/drive/empty-trash")
    async def drive_empty_trash(user_id: str = User):
        root_of(user_id).empty_trash()
        with db:
            db.execute("DELETE FROM trash WHERE user_id=?", (user_id,))
        return {"ok": True}

    # ---- renders ---------------------------------------------------------------

    @app.post("/renders", status_code=201)
    async def submit_render(body: NewRender, user_id: str = User):
        return {"id": work.submit_render(db, time.time(), user_id, body.project_id, body.name, body.frame_start, body.frame_end)}

    @app.post("/renders/{render_id}/cancel")
    async def cancel_render(render_id: str, user_id: str = User):
        work.cancel_render(db, time.time(), user_id, render_id)
        return {"ok": True}

    @app.post("/renders/{render_id}/retry")
    async def retry_render(render_id: str, user_id: str = User):
        work.retry_render(db, time.time(), user_id, render_id)
        return {"ok": True}

    return app
