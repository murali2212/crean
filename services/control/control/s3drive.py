"""The user's cloud drive in an S3 bucket. Same methods and paths as drive.LocalDrive.

Layout: one object per file at <prefix><user_id>/<path>. Folders are empty marker objects ending in '/',
like the S3 console makes, so empty folders survive. Trash is the hidden '.trash/' folder, as on disk.
Credentials come from the standard AWS_ACCESS_KEY_ID / AWS_SECRET_ACCESS_KEY / AWS_REGION variables.
"""
import asyncio
import hashlib
import os
import time
from urllib.parse import quote

from botocore.exceptions import ClientError
from starlette.responses import RedirectResponse

from .drive import DriveError, _stats, check_name, clean, download_headers, numbered, tally

PART_BYTES = 16 * 1024**2  # 16 MiB parts x 10,000 parts allowed by S3 = 160 GiB, above the drive quota
LINK_SECONDS = 300  # downloads are short-lived signed links straight from the bucket


def client():
    import boto3

    return boto3.client("s3", region_name=os.getenv("AWS_REGION") or os.getenv("AWS_DEFAULT_REGION"))


class S3Drive:
    def __init__(self, s3, bucket, prefix):
        self.s3, self.bucket, self.base = s3, bucket, prefix
        self.key = f"s3://{bucket}/{prefix}"

    # ---- keys ----------------------------------------------------------------

    def _k(self, rel):
        return self.base + rel

    def _dir_prefix(self, rel):
        return self.base + (rel + "/" if rel else "")

    def _objects(self, prefix):
        for page in self.s3.get_paginator("list_objects_v2").paginate(Bucket=self.bucket, Prefix=prefix):
            yield from page.get("Contents", [])

    def _head(self, key):
        try:
            return self.s3.head_object(Bucket=self.bucket, Key=key)
        except ClientError as e:
            if e.response["Error"]["Code"] in ("404", "NoSuchKey", "NotFound"):
                return None
            raise

    def _file(self, rel, size, modified):
        return {"name": rel.rpartition("/")[2], "path": rel, "is_dir": False, "size": size, "modified": modified}

    def _folder(self, rel):
        head = self._head(self._dir_prefix(rel))
        return {"name": rel.rpartition("/")[2], "path": rel, "is_dir": True, "size": 0,
                "modified": head["LastModified"].timestamp() if head else 0}

    # ---- queries -------------------------------------------------------------

    def is_file(self, rel):
        return bool(rel) and self._head(self._k(rel)) is not None

    def is_dir(self, rel):
        if not rel:
            return True
        r = self.s3.list_objects_v2(Bucket=self.bucket, Prefix=self._dir_prefix(rel), MaxKeys=1)
        return r.get("KeyCount", 0) > 0

    def exists(self, rel):
        rel = clean(rel)
        return self.is_file(rel) or self.is_dir(rel)

    def listdir(self, rel):
        rel = clean(rel)
        if not self.is_dir(rel):
            raise DriveError(404, "not_found")
        prefix, dirs, files = self._dir_prefix(rel), [], []
        for page in self.s3.get_paginator("list_objects_v2").paginate(Bucket=self.bucket, Prefix=prefix, Delimiter="/"):
            for cp in page.get("CommonPrefixes", []):
                name = cp["Prefix"][len(prefix):-1]
                if not name.startswith("."):
                    dirs.append(self._folder(f"{rel}/{name}" if rel else name))
            for o in page.get("Contents", []):
                name = o["Key"][len(prefix):]
                if name and not name.startswith("."):
                    files.append(self._file(f"{rel}/{name}" if rel else name, o["Size"], o["LastModified"].timestamp()))
        return sorted(dirs, key=lambda e: e["name"].lower()) + sorted(files, key=lambda e: e["name"].lower())

    def _all_files(self, rel):
        """Every visible file under a folder, skipping hidden folders and folder markers."""
        for o in self._objects(self._dir_prefix(rel)):
            path = o["Key"][len(self.base):]
            if path.endswith("/") or any(p.startswith(".") for p in path.split("/")):
                continue
            yield self._file(path, o["Size"], o["LastModified"].timestamp())

    def search(self, query, rel="", limit=100):
        q, out = query.lower(), []
        for e in self._all_files(clean(rel)):
            if q in e["name"].lower():
                out.append(e)
                if len(out) >= limit:
                    break
        return out

    def recent(self, rel="", limit=20):
        # shortcut: lists the whole drive per call, keep an index once drives hold many thousands of files.
        return sorted(self._all_files(clean(rel)), key=lambda e: -e["modified"])[:limit]

    def invalidate(self):
        _stats.pop(self.key, None)

    def stats(self):
        if self.key not in _stats:
            files = ((o["Key"][len(self.base):], o["Size"]) for o in self._objects(self.base) if not o["Key"].endswith("/"))
            _stats[self.key] = tally(files)
        return _stats[self.key]

    def unique(self, rel):
        return numbered(clean(rel), self.exists)

    # ---- changes -------------------------------------------------------------

    def _mark(self, rel):
        self.s3.put_object(Bucket=self.bucket, Key=self._dir_prefix(rel), Body=b"", ServerSideEncryption="AES256")

    def ensure_dir(self, rel):
        rel, sofar = clean(rel), []
        for part in rel.split("/"):
            sofar.append(part)
            self._mark("/".join(sofar))
        self.invalidate()

    def mkdir(self, rel):
        rel = clean(rel)
        if not rel or self.exists(rel):
            raise DriveError(409, "exists")
        if not self.is_dir(rel.rpartition("/")[0]):
            raise DriveError(404, "not_found")
        self._mark(rel)
        self.invalidate()
        return self._folder(rel)

    def _copy_tree(self, src, dst, delete):
        """Copy (and optionally delete) a file or a whole folder from one relative path to another."""
        if self.is_file(src):
            pairs = [(self._k(src), self._k(dst))]
        else:
            sp, dp = self._dir_prefix(src), self._dir_prefix(dst)
            pairs = [(o["Key"], dp + o["Key"][len(sp):]) for o in self._objects(sp)]
            if not any(a == sp for a, _ in pairs):
                pairs.append((None, dp))  # folder had no marker of its own: give the new one a marker
        for a, b in pairs:
            if a is None:
                self.s3.put_object(Bucket=self.bucket, Key=b, Body=b"", ServerSideEncryption="AES256")
            else:
                self.s3.copy({"Bucket": self.bucket, "Key": a}, self.bucket, b, ExtraArgs={"ServerSideEncryption": "AES256"})  # managed copy, works above 5 GB
        if delete:
            keys = [a for a, _ in pairs if a]
            for i in range(0, len(keys), 1000):
                self.s3.delete_objects(Bucket=self.bucket, Delete={"Objects": [{"Key": k} for k in keys[i:i + 1000]], "Quiet": True})
        self.invalidate()

    def _entry(self, rel):
        if self.is_file(rel):
            h = self._head(self._k(rel))
            return self._file(rel, h["ContentLength"], h["LastModified"].timestamp())
        return self._folder(rel)

    def move(self, src, dst):
        src, dst = clean(src), clean(dst)
        if not src or not dst or not self.exists(src) or not self.is_dir(dst.rpartition("/")[0]):
            raise DriveError(404, "not_found")
        if self.exists(dst):
            raise DriveError(409, "exists")
        if self.is_dir(src) and (dst + "/").startswith(src + "/"):
            raise DriveError(400, "into_itself")
        self._copy_tree(src, dst, delete=True)
        return self._entry(dst)

    def copy_dir(self, src, dst):
        self._copy_tree(clean(src), clean(dst), delete=False)

    def trash(self, rel):
        """Delete means move to the hidden trash folder. Recoverable until the user empties the trash."""
        rel = clean(rel)
        if not rel or not self.exists(rel):
            raise DriveError(404, "not_found")
        entry = f"{time.time_ns()}-{rel.rpartition('/')[2]}"
        self._copy_tree(rel, f".trash/{entry}", delete=True)
        return entry

    def restore(self, entry, original):
        check_name(entry)
        src = f".trash/{entry}"
        if not (self.is_file(src) or self.is_dir(src)):
            raise DriveError(404, "not_found")
        dst = clean(original)
        if not self.is_dir(dst.rpartition("/")[0]):
            dst = dst.rpartition("/")[2]  # its folder is gone too: restore to the top of the drive
        dst = self.unique(dst)
        self._copy_tree(src, dst, delete=True)
        return self._entry(dst)

    def empty_trash(self):
        keys = [o["Key"] for o in self._objects(self._dir_prefix(".trash"))]
        for i in range(0, len(keys), 1000):
            self.s3.delete_objects(Bucket=self.bucket, Delete={"Objects": [{"Key": k} for k in keys[i:i + 1000]], "Quiet": True})
        self.invalidate()

    def erase_all(self):
        """Account deletion: every object under the user's prefix, trash included, permanently."""
        keys = [o["Key"] for o in self._objects(self.base)]
        for i in range(0, len(keys), 1000):
            self.s3.delete_objects(Bucket=self.bucket, Delete={"Objects": [{"Key": k} for k in keys[i:i + 1000]], "Quiet": True})
        # Versioned buckets keep old versions; drop those too so nothing of the user remains.
        try:
            pages = self.s3.get_paginator("list_object_versions").paginate(Bucket=self.bucket, Prefix=self.base)
            for page in pages:
                old = [{"Key": v["Key"], "VersionId": v["VersionId"]} for v in page.get("Versions", []) + page.get("DeleteMarkers", [])]
                if old:
                    self.s3.delete_objects(Bucket=self.bucket, Delete={"Objects": old, "Quiet": True})
        except Exception:
            pass  # bucket without versioning
        self.invalidate()

    async def save(self, rel, chunks, quota_left):
        """Stream an upload into the bucket in 16 MiB parts. Returns the entry plus its SHA-256."""
        rel = clean(rel)
        if not rel or not self.is_dir(rel.rpartition("/")[0]):
            raise DriveError(404, "not_found")
        rel = self.unique(rel)
        key, digest, size, buf = self._k(rel), hashlib.sha256(), 0, bytearray()
        upload_id, parts = None, []

        async def flush():
            nonlocal upload_id
            if upload_id is None:
                upload_id = (await asyncio.to_thread(self.s3.create_multipart_upload, Bucket=self.bucket, Key=key, ServerSideEncryption="AES256"))["UploadId"]
            n = len(parts) + 1
            r = await asyncio.to_thread(self.s3.upload_part, Bucket=self.bucket, Key=key, UploadId=upload_id, PartNumber=n, Body=bytes(buf))
            parts.append({"PartNumber": n, "ETag": r["ETag"]})
            buf.clear()

        try:
            async for chunk in chunks:
                size += len(chunk)
                if size > quota_left:
                    raise DriveError(413, "quota_exceeded")
                digest.update(chunk)
                buf.extend(chunk)
                if len(buf) >= PART_BYTES:
                    await flush()
            if upload_id is None:
                await asyncio.to_thread(self.s3.put_object, Bucket=self.bucket, Key=key, Body=bytes(buf), ServerSideEncryption="AES256")
            else:
                if buf:
                    await flush()
                await asyncio.to_thread(self.s3.complete_multipart_upload, Bucket=self.bucket, Key=key, UploadId=upload_id,
                                        MultipartUpload={"Parts": parts})
        except BaseException:
            if upload_id:
                await asyncio.to_thread(self.s3.abort_multipart_upload, Bucket=self.bucket, Key=key, UploadId=upload_id)
            raise
        self.invalidate()
        return {**self._file(rel, size, time.time()), "sha256": digest.hexdigest()}

    def download(self, rel, inline):
        rel = clean(rel)
        if not self.is_file(rel):
            raise DriveError(404, "not_found")
        name = rel.rpartition("/")[2]
        url = self.s3.generate_presigned_url("get_object", ExpiresIn=LINK_SECONDS, Params={
            "Bucket": self.bucket, "Key": self._k(rel),
            "ResponseContentType": download_headers(name, inline),
            "ResponseContentDisposition": f"{'inline' if inline else 'attachment'}; filename*=UTF-8''{quote(name)}",
        })
        return RedirectResponse(url, status_code=307)
