"""Short-lived storage credentials scoped to one user's folder (plan S2, B6).

The desktop drive manager (rclone + WinFsp) and the node agent both mount the user's drive with these.
Long-lived keys stay in the control plane only. From user A's PC or machine, user B's folder is denied
by the credential's own policy, not by our code.
"""
import json
import os
import time
from pathlib import Path
from typing import Protocol


class StorageCreds(Protocol):
    def issue(self, user_id: str) -> dict: ...


class LocalCreds:
    """Development: the drive is a folder on this PC, mounted with rclone's local backend."""

    def __init__(self, base: Path):
        self.base = Path(base)

    def issue(self, user_id):
        path = (self.base / user_id).resolve()
        path.mkdir(parents=True, exist_ok=True)
        return {"kind": "local", "path": str(path), "expires_at": None}


class S3StsCreds:
    """AWS S3: STS federation token whose policy only allows the user's own prefix.
    The IAM user behind the control plane needs sts:GetFederationToken plus the S3 rights it hands out."""

    def __init__(self, bucket: str, prefix: str, region: str, duration_s: int = 3600, sts=None):
        self.bucket, self.prefix, self.region, self.duration_s = bucket, prefix, region, duration_s
        if sts is None:
            import boto3
            sts = boto3.client("sts", region_name=region)
        self.sts = sts

    def policy(self, user_prefix: str) -> str:
        return json.dumps({"Version": "2012-10-17", "Statement": [
            {"Effect": "Allow", "Action": ["s3:GetObject", "s3:PutObject", "s3:DeleteObject", "s3:AbortMultipartUpload", "s3:ListMultipartUploadParts"],
             "Resource": f"arn:aws:s3:::{self.bucket}/{user_prefix}*"},
            {"Effect": "Allow", "Action": ["s3:ListBucket", "s3:ListBucketMultipartUploads"], "Resource": f"arn:aws:s3:::{self.bucket}",
             "Condition": {"StringLike": {"s3:prefix": [f"{user_prefix}*", user_prefix.rstrip('/')]}}},
            {"Effect": "Allow", "Action": ["s3:GetBucketLocation"], "Resource": f"arn:aws:s3:::{self.bucket}"},
        ]})

    def issue(self, user_id):
        user_prefix = f"{self.prefix}{user_id}/"
        r = self.sts.get_federation_token(Name=f"drive-{user_id}"[:32], Policy=self.policy(user_prefix), DurationSeconds=self.duration_s)
        c = r["Credentials"]
        return {"kind": "s3", "provider": "AWS", "region": self.region, "bucket": self.bucket, "prefix": user_prefix,
                "access_key_id": c["AccessKeyId"], "secret_access_key": c["SecretAccessKey"], "session_token": c["SessionToken"],
                "expires_at": c["Expiration"].timestamp() if hasattr(c["Expiration"], "timestamp") else time.time() + self.duration_s}


def from_env(storage_base: Path):
    bucket = os.getenv("CONTROL_S3_BUCKET")
    if bucket:
        return S3StsCreds(bucket, os.getenv("CONTROL_S3_PREFIX", "drive/"), os.getenv("AWS_REGION") or os.getenv("AWS_DEFAULT_REGION") or "ap-south-1")
    return LocalCreds(storage_base)
