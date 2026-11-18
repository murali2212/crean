"""Sign-in (plan B2: email login; Google next). The desktop never talks to the auth provider directly: it
asks the control plane for a code, then exchanges the code for tokens, so a provider can be swapped here.

CONTROL_AUTH:
  none      development only: one local user, no sign-in screen (the default in dev)
  mock      the real sign-in flow with locally signed tokens; the code is printed in the server log
  supabase  Supabase Auth: email one-time codes; tokens verified with the project's JWT secret or JWKS
"""
import logging
import os
import secrets
import time
from typing import Protocol

import httpx
import jwt

log = logging.getLogger("control")


class AuthError(Exception):
    pass


class Auth(Protocol):
    name: str

    def send_code(self, email: str) -> None: ...
    def verify_code(self, email: str, code: str) -> dict: ...  # {access_token, refresh_token, expires_at}
    def refresh(self, refresh_token: str) -> dict: ...
    def verify(self, access_token: str) -> str: ...  # the signed-in email


class MockAuth:
    name = "mock"
    TTL = 3600

    def __init__(self):
        self.secret = secrets.token_hex(32)
        self.codes: dict[str, tuple[str, float]] = {}
        self.refresh_tokens: dict[str, str] = {}

    def send_code(self, email):
        code = f"{secrets.randbelow(1_000_000):06d}"
        self.codes[email] = (code, time.time() + 600)
        log.warning("sign-in code for %s: %s (mock auth, nothing was emailed)", email, code)

    def _tokens(self, email):
        now = time.time()
        access = jwt.encode({"sub": email, "email": email, "aud": "authenticated", "iat": int(now), "exp": int(now + self.TTL)}, self.secret, algorithm="HS256")
        refresh = secrets.token_urlsafe(32)
        self.refresh_tokens[refresh] = email
        return {"access_token": access, "refresh_token": refresh, "expires_at": now + self.TTL}

    def verify_code(self, email, code):
        want = self.codes.get(email)
        if not want or want[1] < time.time() or not secrets.compare_digest(want[0], code):
            raise AuthError("bad_code")
        del self.codes[email]
        return self._tokens(email)

    def refresh(self, refresh_token):
        email = self.refresh_tokens.pop(refresh_token, None)
        if not email:
            raise AuthError("bad_refresh")
        return self._tokens(email)

    def verify(self, access_token):
        try:
            return jwt.decode(access_token, self.secret, algorithms=["HS256"], audience="authenticated")["email"]
        except jwt.PyJWTError as e:
            raise AuthError("bad_token") from e


class SupabaseAuth:
    """Supabase Auth over its REST API. CONTROL_SUPABASE_URL, CONTROL_SUPABASE_ANON_KEY, and either
    CONTROL_SUPABASE_JWT_SECRET (legacy HS256 projects) or nothing (asymmetric keys via JWKS)."""
    name = "supabase"

    def __init__(self, url: str, anon_key: str, jwt_secret: str | None = None, client: httpx.Client | None = None):
        self.url, self.jwt_secret = url.rstrip("/"), jwt_secret
        self.client = client or httpx.Client(timeout=20)
        self.headers = {"apikey": anon_key, "Content-Type": "application/json"}
        self.jwks = None if jwt_secret else jwt.PyJWKClient(f"{self.url}/auth/v1/.well-known/jwks.json")

    def _post(self, path, body):
        r = self.client.post(f"{self.url}/auth/v1/{path}", headers=self.headers, json=body)
        if r.status_code >= 400:
            raise AuthError(r.json().get("error_code") or "auth_failed")
        return r.json()

    @staticmethod
    def _tokens(j):
        return {"access_token": j["access_token"], "refresh_token": j["refresh_token"], "expires_at": j.get("expires_at") or time.time() + j["expires_in"]}

    def send_code(self, email):
        self._post("otp", {"email": email, "create_user": True})

    def verify_code(self, email, code):
        return self._tokens(self._post("verify", {"type": "email", "email": email, "token": code}))

    def refresh(self, refresh_token):
        return self._tokens(self._post("token?grant_type=refresh_token", {"refresh_token": refresh_token}))

    def verify(self, access_token):
        try:
            if self.jwt_secret:
                claims = jwt.decode(access_token, self.jwt_secret, algorithms=["HS256"], audience="authenticated")
            else:
                key = self.jwks.get_signing_key_from_jwt(access_token).key
                claims = jwt.decode(access_token, key, algorithms=["RS256", "ES256"], audience="authenticated")
        except jwt.PyJWTError as e:
            raise AuthError("bad_token") from e
        if not claims.get("email"):
            raise AuthError("no_email")
        return claims["email"]


def from_env(env):
    kind = os.getenv("CONTROL_AUTH", "none" if env == "dev" else "supabase")
    if kind == "none":
        if env != "dev":
            raise RuntimeError("CONTROL_AUTH=none is only allowed with CONTROL_ENV=dev")
        return None
    if kind == "mock":
        return MockAuth()
    if kind == "supabase":
        return SupabaseAuth(os.environ["CONTROL_SUPABASE_URL"], os.environ["CONTROL_SUPABASE_ANON_KEY"], os.getenv("CONTROL_SUPABASE_JWT_SECRET"))
    raise RuntimeError(f"unknown CONTROL_AUTH={kind}")
