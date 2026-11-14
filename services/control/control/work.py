"""Projects and background render jobs."""
import shutil
import uuid

from . import core, drive
from .catalog import APP_BY_ID
from .core import GateError

PROJECT_FOLDERS = ("Assets", "Textures", "Models", "Videos", "Audio", "Exports")
RENDER_PAISE_PER_FRAME = 80  # placeholder until real render costs are measured
MAX_FRAMES = 10_000
SIM_FPS, SIM_PREPARE_S = 2.0, 4  # speed of the simulated renderer in test mode
LIVE_RENDER_SQL = "state IN ('queued', 'preparing', 'rendering')"


# ---- projects ---------------------------------------------------------------

def get_project(db, user_id, project_id):
    p = db.execute("SELECT * FROM projects WHERE id=? AND user_id=? AND deleted_at IS NULL", (project_id, user_id)).fetchone()
    if not p:
        raise GateError("unknown_project", 404)
    return p


def projects(db, root, user_id):
    sizes = drive.stats(root)["projects"]
    rows = db.execute("SELECT * FROM projects WHERE user_id=? AND deleted_at IS NULL ORDER BY COALESCE(last_opened_at, updated_at) DESC", (user_id,))
    blank = {"size_bytes": 0, "file_count": 0, "thumb": None}
    return [{**{k: r[k] for k in ("id", "name", "app_id", "folder", "created_at", "updated_at", "last_opened_at")},
             **sizes.get(r["folder"].split("/", 1)[1], blank)} for r in rows]


def project_for_path(db, user_id, path):
    parts = path.split("/")
    if parts[0] != "Projects" or len(parts) < 2:
        return None
    row = db.execute("SELECT id FROM projects WHERE user_id=? AND folder=? AND deleted_at IS NULL", (user_id, f"Projects/{parts[1]}")).fetchone()
    return row[0] if row else None


def _need_app(app_id):
    if APP_BY_ID.get(app_id, {}).get("status") != "available":
        raise GateError("app_unavailable", 409)


def create_project(db, root, now, user_id, name, app_id):
    name = name.strip()
    drive.check_name(name)
    _need_app(app_id)
    (root / "Projects").mkdir(exist_ok=True)
    folder = drive.resolve(root, f"Projects/{name}")
    if folder.exists():
        raise GateError("project_exists", 409)
    folder.mkdir()
    for sub in PROJECT_FOLDERS:
        (folder / sub).mkdir()
    drive.invalidate(root)
    project_id = uuid.uuid4().hex
    with db:
        db.execute("INSERT INTO projects(id, user_id, name, app_id, folder, created_at, updated_at) VALUES(?, ?, ?, ?, ?, ?, ?)",
                   (project_id, user_id, name, app_id, f"Projects/{name}", now, now))
        core.audit(db, now, user_id, "project_created", project_id, name=name)
    return project_id


def rename_project(db, root, now, user_id, project_id, name):
    p, name = get_project(db, user_id, project_id), name.strip()
    if name == p["name"]:
        return
    try:
        drive.move(root, p["folder"], f"Projects/{name}")
    except drive.DriveError as e:
        if e.code == "exists":
            raise GateError("project_exists", 409) from e
        raise
    with db:
        db.execute("UPDATE projects SET name=?, folder=?, updated_at=? WHERE id=?", (name, f"Projects/{name}", now, project_id))
        db.execute(f"UPDATE renders SET output=replace(output, ?, ?) WHERE project_id=? AND {LIVE_RENDER_SQL}",
                   (p["folder"] + "/", f"Projects/{name}/", project_id))
        core.audit(db, now, user_id, "project_renamed", project_id, name=name, was=p["name"])


def duplicate_project(db, root, now, user_id, project_id):
    p = get_project(db, user_id, project_id)
    st = drive.stats(root)
    size = st["projects"].get(p["name"], {}).get("size_bytes", 0)
    if st["used"] + size > drive.QUOTA_BYTES:
        raise drive.DriveError(413, "quota_exceeded")
    target = drive.unique(drive.resolve(root, f"Projects/{p['name']} copy"))
    shutil.copytree(drive.resolve(root, p["folder"]), target)
    drive.invalidate(root)
    new_id = uuid.uuid4().hex
    with db:
        db.execute("INSERT INTO projects(id, user_id, name, app_id, folder, created_at, updated_at) VALUES(?, ?, ?, ?, ?, ?, ?)",
                   (new_id, user_id, target.name, p["app_id"], f"Projects/{target.name}", now, now))
        core.audit(db, now, user_id, "project_created", new_id, name=target.name, copied_from=p["name"])
    return new_id


def delete_project(db, root, now, user_id, project_id):
    """Soft delete: the folder goes to the drive trash and render jobs still in flight are cancelled."""
    p = get_project(db, user_id, project_id)
    entry = drive.trash(root, p["folder"]) if drive.resolve(root, p["folder"]).exists() else None
    with db:
        if entry:
            db.execute("INSERT INTO trash(user_id, entry, original, project_id, created_at) VALUES(?, ?, ?, ?, ?)",
                       (user_id, entry, p["folder"], project_id, now))
        db.execute("UPDATE projects SET deleted_at=? WHERE id=?", (now, project_id))
        db.execute(f"UPDATE renders SET state='cancelled', ended_at=? WHERE project_id=? AND {LIVE_RENDER_SQL}", (now, project_id))
        core.audit(db, now, user_id, "project_deleted", project_id, name=p["name"])


def restore_project(db, root, now, user_id, project_id):
    """Undo a delete: bring the folder back from the trash and the project back into the list."""
    p = db.execute("SELECT * FROM projects WHERE id=? AND user_id=? AND deleted_at IS NOT NULL", (project_id, user_id)).fetchone()
    row = db.execute("SELECT entry FROM trash WHERE user_id=? AND project_id=?", (user_id, project_id)).fetchone()
    if not p or not row:
        raise GateError("not_restorable", 404)
    if drive.resolve(root, p["folder"]).exists():
        raise GateError("project_exists", 409)
    drive.restore(root, row["entry"], p["folder"])
    with db:
        db.execute("DELETE FROM trash WHERE user_id=? AND entry=?", (user_id, row["entry"]))
        db.execute("UPDATE projects SET deleted_at=NULL, updated_at=? WHERE id=?", (now, project_id))
        core.audit(db, now, user_id, "project_restored", project_id, name=p["name"])


def set_project_app(db, now, user_id, project_id, app_id):
    get_project(db, user_id, project_id)
    _need_app(app_id)
    with db:
        db.execute("UPDATE projects SET app_id=?, updated_at=? WHERE id=?", (app_id, now, project_id))


# ---- renders ----------------------------------------------------------------

def get_render(db, user_id, render_id):
    r = db.execute("SELECT * FROM renders WHERE id=? AND user_id=?", (render_id, user_id)).fetchone()
    if not r:
        raise GateError("unknown_render", 404)
    return r


def submit_render(db, now, user_id, project_id, name, frame_start, frame_end):
    p, name = get_project(db, user_id, project_id), name.strip()
    if p["app_id"] != "blender":  # Resolve deliveries need their own job type
        raise GateError("render_unsupported", 422)
    drive.check_name(name)
    frames = frame_end - frame_start + 1
    if not 1 <= frames <= MAX_FRAMES:
        raise GateError("bad_frames", 422)
    est = frames * RENDER_PAISE_PER_FRAME
    have = core.balance(db, user_id)
    if have < est:  # the wallet must cover the whole estimate before a job is accepted
        raise GateError("insufficient_credits", 402, need_paise=est, balance_paise=have)
    if core.over_limit(db, user_id, now, est):
        raise GateError("spending_limit", 402)
    render_id = uuid.uuid4().hex
    with db:
        db.execute("INSERT INTO renders(id, user_id, project_id, name, state, frames_total, est_paise, output, created_at) "
                   "VALUES(?, ?, ?, ?, 'queued', ?, ?, ?, ?)",
                   (render_id, user_id, project_id, name, frames, est, f"{p['folder']}/Exports/{name}", now))
        core.audit(db, now, user_id, "render_submitted", project_id, name=name, frames=frames)
    return render_id


def cancel_render(db, now, user_id, render_id):
    r = get_render(db, user_id, render_id)
    if r["state"] in ("queued", "preparing", "rendering"):
        _end_render(db, now, r, "cancelled")


def retry_render(db, now, user_id, render_id):
    """Back to the queue. Frames already rendered are kept, so only the rest is done and charged."""
    r = get_render(db, user_id, render_id)
    if r["state"] not in ("failed", "cancelled"):
        raise GateError("not_retryable", 409)
    get_project(db, user_id, r["project_id"])
    left = (r["frames_total"] - r["frames_done"]) * RENDER_PAISE_PER_FRAME
    have = core.balance(db, user_id)
    if have < left:
        raise GateError("insufficient_credits", 402, need_paise=left, balance_paise=have)
    with db:
        db.execute("UPDATE renders SET state='queued', error=NULL, ended_at=NULL, last_at=NULL WHERE id=?", (render_id,))


def _end_render(db, now, r, state, error=None):
    with db:
        db.execute("UPDATE renders SET state=?, error=?, ended_at=? WHERE id=?", (state, error, now, r["id"]))
        core.audit(db, now, r["user_id"], f"render_{state}", r["project_id"], name=r["name"], error=error)


def tick_renders(db, now, simulate):
    """Advance render jobs, one at a time per user, charging per finished frame.

    There is no real render backend yet. With `simulate` (test mode) frames are counted, not rendered, and
    nothing is written to the drive. Without it, jobs simply wait in the queue.
    """
    if not simulate:
        return
    for (user_id,) in db.execute(f"SELECT DISTINCT user_id FROM renders WHERE {LIVE_RENDER_SQL}").fetchall():
        r = db.execute("SELECT * FROM renders WHERE user_id=? AND state IN ('preparing', 'rendering')", (user_id,)).fetchone()
        if not r:
            r = db.execute("SELECT * FROM renders WHERE user_id=? AND state='queued' ORDER BY created_at LIMIT 1", (user_id,)).fetchone()
            with db:
                db.execute("UPDATE renders SET state='preparing', started_at=COALESCE(started_at, ?), last_at=? WHERE id=?", (now, now, r["id"]))
        elif r["state"] == "preparing":
            if now - r["last_at"] >= SIM_PREPARE_S:
                with db:
                    db.execute("UPDATE renders SET state='rendering', last_at=? WHERE id=?", (now, r["id"]))
        else:
            due = min(int((now - r["last_at"]) * SIM_FPS), r["frames_total"] - r["frames_done"])
            if due <= 0:
                continue
            blocked = core.over_limit(db, user_id, now)
            paid = 0 if blocked else min(due, core.balance(db, user_id) // RENDER_PAISE_PER_FRAME)
            if paid:
                with db:
                    core.debit(db, now, user_id, paid * RENDER_PAISE_PER_FRAME, "render", r["id"])
                    db.execute("UPDATE renders SET frames_done=frames_done+?, charged_paise=charged_paise+?, last_at=? WHERE id=?",
                               (paid, paid * RENDER_PAISE_PER_FRAME, now, r["id"]))
            if r["frames_done"] + paid == r["frames_total"]:
                _end_render(db, now, r, "completed")
            elif paid < due:
                _end_render(db, now, r, "failed", "spending_limit" if blocked else "out_of_credits")
