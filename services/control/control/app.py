"""HTTP surface of the control plane. Run with: uvicorn control.app:create_app --factory"""
import asyncio
import logging
import mimetypes
import os
import time
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import Depends, FastAPI, HTTPException, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from pydantic import BaseModel, Field

from . import catalog, core, drive, work
from .providers.mock import MockProvider

log = logging.getLogger("control")
Name = Field(min_length=1, max_length=200)
DrivePath = Field(max_length=1000)


class TopUp(BaseModel):
    amount_paise: int
    idem_key: str = Field(min_length=8, max_length=64)


class Launch(BaseModel):
    app_id: str = Field(max_length=32)
    project_id: str | None = Field(default=None, max_length=32)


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


def create_app(env=None, db_path=None, providers=None, tick_seconds=None, storage=None):
    env = env or os.getenv("CONTROL_ENV", "prod")
    dev = env == "dev"
    if tick_seconds is None:
        tick_seconds = float(os.getenv("CONTROL_TICK_SECONDS", "60"))
    if providers is None:
        if not dev:
            raise RuntimeError("No real GPU provider is configured yet. Run with CONTROL_ENV=dev.")
        providers = [MockProvider("mock-a", price=1500, latency_ms=18), MockProvider("mock-b", price=2800, latency_ms=25)]
    db = core.connect(db_path or os.getenv("CONTROL_DB", "control.db"))
    storage = Path(storage or os.getenv("CONTROL_STORAGE", "storage"))

    def tick_all():
        now = time.time()
        core.tick(db, providers, now)
        work.tick_renders(db, now, simulate=dev)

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
    app.add_middleware(CORSMiddleware, allow_origins=["http://localhost:5173"], allow_methods=["GET", "POST", "PUT"], allow_headers=["content-type"])

    # Endpoints and dependencies are `async def` on purpose: everything touching the one SQLite connection
    # runs on the event loop, so there is no concurrent access. shortcut: revisit with a pool on Postgres.

    async def current_user() -> str:
        # shortcut: one local dev user, replace with verified Supabase JWTs before any real user exists.
        if not dev:
            raise HTTPException(401)
        return core.ensure_user(db, time.time(), os.getenv("CONTROL_DEV_EMAIL", "dev@local"))

    User = Depends(current_user)

    def root_of(user_id):
        return drive.user_root(storage, user_id)

    @app.exception_handler(core.GateError)
    async def gate_error(request: Request, e: core.GateError):
        return JSONResponse({"error": e.code, **e.detail}, status_code=e.status)

    @app.exception_handler(drive.DriveError)
    async def drive_error(request: Request, e: drive.DriveError):
        return JSONResponse({"error": e.code}, status_code=e.status)

    @app.get("/health")
    async def health():
        return {"ok": True}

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
        email = db.execute("SELECT email FROM users WHERE id=?", (user_id,)).fetchone()[0]
        s = db.execute("SELECT * FROM sessions WHERE user_id=? ORDER BY created_at DESC LIMIT 1", (user_id,)).fetchone()
        st = drive.stats(root)
        return {
            "me": {"email": email, "name": email.split("@")[0], "balance_paise": core.balance(db, user_id),
                   "month_usage_paise": core.month_usage(db, user_id, now), "test_mode": dev,
                   "topup_amounts": core.TOPUP_AMOUNTS, "topup_min": core.TOPUP_MIN, "topup_max": core.TOPUP_MAX},
            "apps": catalog.APPS,
            "categories": catalog.CATEGORIES,
            "session": core.view(db, providers, s) if s else None,
            "projects": work.projects(db, root, user_id),
            "renders": [dict(r) for r in db.execute("SELECT * FROM renders WHERE user_id=? ORDER BY created_at DESC LIMIT 100", (user_id,))],
            "render_paise_per_frame": work.RENDER_PAISE_PER_FRAME,
            "storage": {"used_bytes": st["used"], "trash_bytes": st["trash"], "quota_bytes": drive.QUOTA_BYTES},
            "settings": core.get_settings(db, user_id),
        }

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
        session_id = core.launch(db, providers, time.time(), user_id, body.app_id, body.project_id)
        return core.view(db, providers, core.get_session(db, session_id))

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
        return drive.listdir(root_of(user_id), path)

    @app.get("/drive/search")
    async def drive_search(q: str, path: str = "", user_id: str = User):
        return drive.search(root_of(user_id), q[:100], path) if q.strip() else []

    @app.get("/drive/recent")
    async def drive_recent(path: str = "", user_id: str = User):
        return drive.recent(root_of(user_id), path)

    @app.post("/drive/folder", status_code=201)
    async def drive_mkdir(body: PathBody, user_id: str = User):
        return drive.mkdir(root_of(user_id), body.path)

    @app.put("/drive/file", status_code=201)
    async def drive_upload(request: Request, path: str, user_id: str = User):
        root = root_of(user_id)
        left = drive.QUOTA_BYTES - drive.stats(root)["used"]
        if int(request.headers.get("content-length") or 0) > left:
            raise drive.DriveError(413, "quota_exceeded")
        saved = await drive.save(root, path, request.stream(), left)
        with db:
            core.audit(db, time.time(), user_id, "file_uploaded", work.project_for_path(db, user_id, saved["path"]),
                       path=saved["path"], size=saved["size"])
        return saved

    @app.get("/drive/file")
    async def drive_download(path: str, inline: bool = False, user_id: str = User):
        # shortcut: no auth on downloads beyond the dev user, use short-lived signed URLs with real accounts.
        p = drive.resolve(root_of(user_id), path)
        if not p.is_file():
            raise drive.DriveError(404, "not_found")
        mime = mimetypes.guess_type(p.name)[0] or "application/octet-stream"
        if inline and mime.split("/")[0] not in ("image", "video", "audio"):
            mime = "text/plain; charset=utf-8"  # previews never let the browser run an uploaded HTML or script file
        return FileResponse(p, media_type=mime, filename=p.name, content_disposition_type="inline" if inline else "attachment",
                            headers={"X-Content-Type-Options": "nosniff", "Content-Security-Policy": "sandbox"})

    @app.post("/drive/move")
    async def drive_move(body: MoveBody, user_id: str = User):
        guard_project_folder(user_id, body.src)
        return drive.move(root_of(user_id), body.src, body.dst)

    @app.post("/drive/delete")
    async def drive_delete(body: PathBody, user_id: str = User):
        guard_project_folder(user_id, body.path)
        entry = drive.trash(root_of(user_id), body.path)
        with db:
            db.execute("INSERT INTO trash(user_id, entry, original, created_at) VALUES(?, ?, ?, ?)",
                       (user_id, entry, body.path.replace("\\", "/").strip("/"), time.time()))
        return {"ok": True, "undo": entry}

    @app.post("/drive/restore")
    async def drive_restore(body: Undo, user_id: str = User):
        row = db.execute("SELECT * FROM trash WHERE user_id=? AND entry=? AND project_id IS NULL", (user_id, body.entry)).fetchone()
        if not row:
            raise drive.DriveError(404, "not_found")
        restored = drive.restore(root_of(user_id), row["entry"], row["original"])
        with db:
            db.execute("DELETE FROM trash WHERE user_id=? AND entry=?", (user_id, row["entry"]))
        return restored

    @app.post("/drive/empty-trash")
    async def drive_empty_trash(user_id: str = User):
        drive.empty_trash(root_of(user_id))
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
