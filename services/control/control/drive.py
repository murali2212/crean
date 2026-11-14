"""The user's cloud drive.

shortcut: files live on local disk under CONTROL_STORAGE; swap for object storage (same relative paths)
when the storage account exists. Nothing here ever deletes user files except `empty_trash`.
"""
import hashlib
import os
import shutil
import time
import uuid
from pathlib import Path

QUOTA_BYTES = 100 * 1024**3  # alpha limit from the MVP plan
RESERVED = {"CON", "PRN", "AUX", "NUL", *(f"COM{i}" for i in range(1, 10)), *(f"LPT{i}" for i in range(1, 10))}
BAD_CHARS = set('<>:"|?*\\')
IMAGE_EXT = {".png", ".jpg", ".jpeg", ".webp"}


class DriveError(Exception):
    def __init__(self, status, code):
        super().__init__(code)
        self.status, self.code = status, code


def user_root(storage, user_id):
    root = Path(storage) / user_id
    root.mkdir(parents=True, exist_ok=True)
    return root


def check_name(name):
    """One path segment. Leading dots are reserved for our own folders (.trash, .tmp), which also blocks '..'."""
    if (not name or len(name) > 200 or name.startswith(".") or name.endswith((" ", "."))
            or any(c in BAD_CHARS or ord(c) < 32 for c in name) or name.split(".")[0].upper() in RESERVED):
        raise DriveError(400, "bad_name")


def resolve(root, rel):
    """Trust boundary: turn a client path into a real path that is guaranteed to stay inside the user's root."""
    parts = [p for p in (rel or "").replace("\\", "/").split("/") if p]
    for part in parts:
        check_name(part)
    target = root.joinpath(*parts)
    if not target.resolve().is_relative_to(root.resolve()):  # symlink or junction pointing outside
        raise DriveError(400, "bad_path")
    return target


def entry(root, p):
    st = p.stat()
    return {"name": p.name, "path": p.relative_to(root).as_posix(), "is_dir": p.is_dir(),
            "size": 0 if p.is_dir() else st.st_size, "modified": st.st_mtime}


def listdir(root, rel):
    d = resolve(root, rel)
    if not d.is_dir():
        raise DriveError(404, "not_found")
    items = [entry(root, p) for p in d.iterdir() if not p.name.startswith(".")]
    return sorted(items, key=lambda e: (not e["is_dir"], e["name"].lower()))


def _files(base):
    for dirpath, dirnames, filenames in os.walk(base):
        dirnames[:] = [d for d in dirnames if not d.startswith(".")]
        for name in filenames:
            if not name.startswith("."):
                yield Path(dirpath) / name


def search(root, query, rel="", limit=100):
    q, out = query.lower(), []
    for p in _files(resolve(root, rel)):
        if q in p.name.lower():
            out.append(entry(root, p))
            if len(out) >= limit:
                break
    return out


def recent(root, rel="", limit=20):
    # shortcut: full walk per call, keep an index once drives hold many thousands of files.
    return sorted((entry(root, p) for p in _files(resolve(root, rel))), key=lambda e: -e["modified"])[:limit]


_stats: dict[str, dict] = {}


def invalidate(root):
    _stats.pop(str(root), None)


def stats(root):
    """Cached totals: bytes used, bytes in trash, and per-project size, file count and first image."""
    key = str(root)
    if key not in _stats:
        used, projects = 0, {}
        for p in _files(root):
            size = p.stat().st_size
            used += size
            parts = p.relative_to(root).parts
            if parts[0] == "Projects" and len(parts) > 2:
                proj = projects.setdefault(parts[1], {"size_bytes": 0, "file_count": 0, "thumb": None})
                proj["size_bytes"] += size
                proj["file_count"] += 1
                if not proj["thumb"] and p.suffix.lower() in IMAGE_EXT:
                    proj["thumb"] = p.relative_to(root).as_posix()
        trash = root / ".trash"
        trash_bytes = sum(f.stat().st_size for f in trash.rglob("*") if f.is_file()) if trash.exists() else 0
        _stats[key] = {"used": used, "trash": trash_bytes, "projects": projects}
    return _stats[key]


def unique(path):
    """Never overwrite: 'clip.mp4' becomes 'clip (2).mp4'."""
    if not path.exists():
        return path
    for i in range(2, 1000):
        candidate = path.with_name(f"{path.stem} ({i}){path.suffix}")
        if not candidate.exists():
            return candidate
    raise DriveError(409, "exists")


def mkdir(root, rel):
    p = resolve(root, rel)
    if p.exists():
        raise DriveError(409, "exists")
    if not p.parent.is_dir():
        raise DriveError(404, "not_found")
    p.mkdir()
    invalidate(root)
    return entry(root, p)


def move(root, src, dst):
    s, d = resolve(root, src), resolve(root, dst)
    if s == root or not s.exists() or not d.parent.is_dir():
        raise DriveError(404, "not_found")
    if d.exists():
        raise DriveError(409, "exists")
    if s.is_dir() and d.resolve().is_relative_to(s.resolve()):
        raise DriveError(400, "into_itself")
    s.rename(d)
    invalidate(root)
    return entry(root, d)


def trash(root, rel):
    """Delete means move to the hidden trash folder. Recoverable until the user empties the trash."""
    s = resolve(root, rel)
    if s == root or not s.exists():
        raise DriveError(404, "not_found")
    bin_dir = root / ".trash"
    bin_dir.mkdir(exist_ok=True)
    entry = f"{time.time_ns()}-{s.name}"
    s.rename(bin_dir / entry)
    invalidate(root)
    return entry


def restore(root, entry, original):
    """Undo a trash: put the item back where it was, as a numbered copy if that name is taken again."""
    check_name(entry)
    src = root / ".trash" / entry
    if not src.exists():
        raise DriveError(404, "not_found")
    dst = resolve(root, original)
    if not dst.parent.is_dir():
        dst = root / dst.name  # its folder is gone too: restore to the top of the drive
    dst = unique(dst)
    src.rename(dst)
    invalidate(root)
    return globals()["entry"](root, dst)


def empty_trash(root):
    shutil.rmtree(root / ".trash", ignore_errors=True)
    invalidate(root)


async def save(root, rel, chunks, quota_left):
    """Stream an upload to a temp file, then move it into place. Returns the entry plus its SHA-256."""
    target = resolve(root, rel)
    if target == root or not target.parent.is_dir():
        raise DriveError(404, "not_found")
    tmp_dir = root / ".tmp"
    tmp_dir.mkdir(exist_ok=True)
    tmp = tmp_dir / uuid.uuid4().hex
    digest, size = hashlib.sha256(), 0
    try:
        with open(tmp, "wb") as f:
            async for chunk in chunks:
                size += len(chunk)
                if size > quota_left:
                    raise DriveError(413, "quota_exceeded")
                digest.update(chunk)
                f.write(chunk)
        target = unique(target)
        os.replace(tmp, target)
    finally:
        tmp.unlink(missing_ok=True)
    invalidate(root)
    return {**entry(root, target), "sha256": digest.hexdigest()}
