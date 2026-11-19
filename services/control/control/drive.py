"""The user's cloud drive.

Two backends with the same methods: `LocalDrive` keeps files on disk under CONTROL_STORAGE (dev fallback),
`S3Drive` (in s3drive.py) keeps them in an S3 bucket when CONTROL_S3_BUCKET is set. Paths are the same
relative paths in both. Nothing here ever deletes user files except `empty_trash`.
"""
import hashlib
import mimetypes
import os
import shutil
import time
import uuid
from pathlib import Path

from starlette.responses import FileResponse

QUOTA_BYTES = 100 * 1024**3  # alpha limit from the MVP plan
RESERVED = {"CON", "PRN", "AUX", "NUL", *(f"COM{i}" for i in range(1, 10)), *(f"LPT{i}" for i in range(1, 10))}
BAD_CHARS = set('<>:"|?*\\')
IMAGE_EXT = {".png", ".jpg", ".jpeg", ".webp"}


class DriveError(Exception):
    def __init__(self, status, code):
        super().__init__(code)
        self.status, self.code = status, code


def check_name(name):
    """One path segment. Leading dots are reserved for our own folders (.trash, .tmp), which also blocks '..'."""
    if (not name or len(name) > 200 or name.startswith(".") or name.endswith((" ", "."))
            or any(c in BAD_CHARS or ord(c) < 32 for c in name) or name.split(".")[0].upper() in RESERVED):
        raise DriveError(400, "bad_name")


def clean(rel):
    """Validate a client path and return it as 'a/b/c' ('' is the drive's top)."""
    parts = [p for p in (rel or "").replace("\\", "/").split("/") if p]
    for part in parts:
        check_name(part)
    return "/".join(parts)


def numbered(rel, taken):
    """Never overwrite: 'clip.mp4' becomes 'clip (2).mp4'. `taken(rel)` says whether a path is in use."""
    if not taken(rel):
        return rel
    head, _, name = rel.rpartition("/")
    p = Path(name)
    for i in range(2, 1000):
        candidate = f"{head}/{p.stem} ({i}){p.suffix}" if head else f"{p.stem} ({i}){p.suffix}"
        if not taken(candidate):
            return candidate
    raise DriveError(409, "exists")


def download_headers(name, inline):
    mime = mimetypes.guess_type(name)[0] or "application/octet-stream"
    if inline and mime.split("/")[0] not in ("image", "video", "audio"):
        mime = "text/plain; charset=utf-8"  # previews never let the browser run an uploaded HTML or script file
    return mime


_stats: dict[str, dict] = {}


def tally(files):
    """Totals from (relative path, size) pairs: bytes used, bytes in trash, and per-project size, count and first image."""
    used, trash, projects = 0, 0, {}
    for rel, size in files:
        parts = rel.split("/")
        if parts[0] == ".trash":
            trash += size
            continue
        if any(p.startswith(".") for p in parts):
            continue
        used += size
        if parts[0] == "Projects" and len(parts) > 2:
            proj = projects.setdefault(parts[1], {"size_bytes": 0, "file_count": 0, "thumb": None})
            proj["size_bytes"] += size
            proj["file_count"] += 1
            if not proj["thumb"] and Path(rel).suffix.lower() in IMAGE_EXT:
                proj["thumb"] = rel
    return {"used": used, "trash": trash, "projects": projects}


class LocalDrive:
    """shortcut: files on local disk, used when no S3 bucket is configured."""

    def __init__(self, root):
        self.root = Path(root)
        self.root.mkdir(parents=True, exist_ok=True)
        self.key = str(self.root)

    def resolve(self, rel):
        """Trust boundary: turn a client path into a real path that is guaranteed to stay inside the user's root."""
        target = self.root.joinpath(*[p for p in clean(rel).split("/") if p])
        if not target.resolve().is_relative_to(self.root.resolve()):  # symlink or junction pointing outside
            raise DriveError(400, "bad_path")
        return target

    def _entry(self, p):
        st = p.stat()
        return {"name": p.name, "path": p.relative_to(self.root).as_posix(), "is_dir": p.is_dir(),
                "size": 0 if p.is_dir() else st.st_size, "modified": st.st_mtime}

    def exists(self, rel):
        return self.resolve(rel).exists()

    def is_dir(self, rel):
        return self.resolve(rel).is_dir()

    def listdir(self, rel):
        d = self.resolve(rel)
        if not d.is_dir():
            raise DriveError(404, "not_found")
        items = [self._entry(p) for p in d.iterdir() if not p.name.startswith(".")]
        return sorted(items, key=lambda e: (not e["is_dir"], e["name"].lower()))

    def _files(self, base):
        for dirpath, dirnames, filenames in os.walk(base):
            dirnames[:] = [d for d in dirnames if not d.startswith(".")]
            for name in filenames:
                if not name.startswith("."):
                    yield Path(dirpath) / name

    def search(self, query, rel="", limit=100):
        q, out = query.lower(), []
        for p in self._files(self.resolve(rel)):
            if q in p.name.lower():
                out.append(self._entry(p))
                if len(out) >= limit:
                    break
        return out

    def recent(self, rel="", limit=20):
        # shortcut: full walk per call, keep an index once drives hold many thousands of files.
        return sorted((self._entry(p) for p in self._files(self.resolve(rel))), key=lambda e: -e["modified"])[:limit]

    def invalidate(self):
        _stats.pop(self.key, None)

    def stats(self):
        if self.key not in _stats:
            files = ((f.relative_to(self.root).as_posix(), f.stat().st_size) for f in self.root.rglob("*") if f.is_file())
            _stats[self.key] = tally(files)
        return _stats[self.key]

    def unique(self, rel):
        return numbered(clean(rel), self.exists)

    def ensure_dir(self, rel):
        self.resolve(rel).mkdir(parents=True, exist_ok=True)
        self.invalidate()

    def mkdir(self, rel):
        p = self.resolve(rel)
        if p.exists():
            raise DriveError(409, "exists")
        if not p.parent.is_dir():
            raise DriveError(404, "not_found")
        p.mkdir()
        self.invalidate()
        return self._entry(p)

    def move(self, src, dst):
        s, d = self.resolve(src), self.resolve(dst)
        if s == self.root or not s.exists() or not d.parent.is_dir():
            raise DriveError(404, "not_found")
        if d.exists():
            raise DriveError(409, "exists")
        if s.is_dir() and d.resolve().is_relative_to(s.resolve()):
            raise DriveError(400, "into_itself")
        s.rename(d)
        self.invalidate()
        return self._entry(d)

    def copy_dir(self, src, dst):
        shutil.copytree(self.resolve(src), self.resolve(dst))
        self.invalidate()

    def trash(self, rel):
        """Delete means move to the hidden trash folder. Recoverable until the user empties the trash."""
        s = self.resolve(rel)
        if s == self.root or not s.exists():
            raise DriveError(404, "not_found")
        bin_dir = self.root / ".trash"
        bin_dir.mkdir(exist_ok=True)
        entry = f"{time.time_ns()}-{s.name}"
        s.rename(bin_dir / entry)
        self.invalidate()
        return entry

    def restore(self, entry, original):
        """Undo a trash: put the item back where it was, as a numbered copy if that name is taken again."""
        check_name(entry)
        src = self.root / ".trash" / entry
        if not src.exists():
            raise DriveError(404, "not_found")
        dst = clean(original)
        if not self.is_dir(dst.rpartition("/")[0]):
            dst = dst.rpartition("/")[2]  # its folder is gone too: restore to the top of the drive
        dst = self.resolve(self.unique(dst))
        src.rename(dst)
        self.invalidate()
        return self._entry(dst)

    def empty_trash(self):
        shutil.rmtree(self.root / ".trash", ignore_errors=True)
        self.invalidate()

    def erase_all(self):
        """Account deletion: every file, the trash and temp files, permanently."""
        shutil.rmtree(self.root, ignore_errors=True)
        self.invalidate()

    async def save(self, rel, chunks, quota_left):
        """Stream an upload to a temp file, then move it into place. Returns the entry plus its SHA-256."""
        target = self.resolve(rel)
        if target == self.root or not target.parent.is_dir():
            raise DriveError(404, "not_found")
        tmp_dir = self.root / ".tmp"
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
            target = self.resolve(self.unique(rel))
            os.replace(tmp, target)
        finally:
            tmp.unlink(missing_ok=True)
        self.invalidate()
        return {**self._entry(target), "sha256": digest.hexdigest()}

    def download(self, rel, inline):
        p = self.resolve(rel)
        if not p.is_file():
            raise DriveError(404, "not_found")
        return FileResponse(p, media_type=download_headers(p.name, inline), filename=p.name,
                            content_disposition_type="inline" if inline else "attachment",
                            headers={"X-Content-Type-Options": "nosniff", "Content-Security-Policy": "sandbox"})
