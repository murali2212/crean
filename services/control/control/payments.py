"""Top-ups through a hosted checkout (plan S7, B6). One class per payment provider, same two methods.

Credit is added only from a signature-verified provider event, and at most once per provider payment id
(the ledger's idem_key is unique). The mock provider signs its own events with the same HMAC scheme, so
the verification path is exercised in development too.
"""
import hashlib
import hmac
import json
import secrets
from typing import Protocol, TypedDict

import httpx


class InvalidSignature(Exception):
    pass


class Checkout(TypedDict):
    provider_ref: str
    checkout_url: str


class PaymentEvent(TypedDict):
    ref: str  # our payment id, sent to the provider at checkout
    payment_id: str  # the provider's id for the money that moved; the idempotency key
    amount_paise: int


class Payments(Protocol):
    name: str

    def create_checkout(self, ref: str, amount_paise: int, email: str, return_url: str) -> Checkout: ...
    def parse_webhook(self, body: bytes, signature: str) -> PaymentEvent | None: ...  # None: an event we ignore


def _verify(secret: str, body: bytes, signature: str) -> None:
    want = hmac.new(secret.encode(), body, hashlib.sha256).hexdigest()
    if not signature or not hmac.compare_digest(want, signature):
        raise InvalidSignature()


class MockPayments:
    """Test checkout served by the control plane itself: /pay/mock/<ref>. Nothing is charged."""
    name = "mock"

    def __init__(self, public_url: str):
        self.public_url = public_url.rstrip("/")
        self.secret = secrets.token_hex(16)

    def create_checkout(self, ref, amount_paise, email, return_url):
        return {"provider_ref": f"mock_{ref}", "checkout_url": f"{self.public_url}/pay/mock/{ref}"}

    def sign(self, body: bytes) -> str:
        return hmac.new(self.secret.encode(), body, hashlib.sha256).hexdigest()

    def paid_event(self, ref: str, amount_paise: int) -> bytes:
        return json.dumps({"event": "paid", "ref": ref, "payment_id": f"mockpay_{secrets.token_hex(6)}", "amount_paise": amount_paise}).encode()

    def parse_webhook(self, body, signature):
        _verify(self.secret, body, signature)
        e = json.loads(body)
        if e.get("event") != "paid":
            return None
        return {"ref": e["ref"], "payment_id": e["payment_id"], "amount_paise": int(e["amount_paise"])}


class RazorpayPayments:
    """Razorpay Payment Links: a hosted page with UPI, so no card or UPI details ever touch our code.
    Keys: CONTROL_RAZORPAY_KEY_ID, CONTROL_RAZORPAY_KEY_SECRET, CONTROL_RAZORPAY_WEBHOOK_SECRET.
    In the Razorpay dashboard, point a webhook for `payment_link.paid` at <public url>/pay/razorpay/webhook."""
    name = "razorpay"
    API = "https://api.razorpay.com/v1"

    def __init__(self, key_id: str, key_secret: str, webhook_secret: str, client: httpx.Client | None = None):
        self.auth = (key_id, key_secret)
        self.webhook_secret = webhook_secret
        self.client = client or httpx.Client(timeout=20)

    def create_checkout(self, ref, amount_paise, email, return_url):
        r = self.client.post(f"{self.API}/payment_links", auth=self.auth, json={
            "amount": amount_paise, "currency": "INR", "accept_partial": False, "reference_id": ref,
            "description": "Cloud credits", "customer": {"email": email}, "notify": {"sms": False, "email": False},
            "reminder_enable": False, "callback_url": return_url, "callback_method": "get", "upi_link": True,
        })
        r.raise_for_status()
        link = r.json()
        return {"provider_ref": link["id"], "checkout_url": link["short_url"]}

    def parse_webhook(self, body, signature):
        _verify(self.webhook_secret, body, signature)
        e = json.loads(body)
        if e.get("event") != "payment_link.paid":
            return None
        link = e["payload"]["payment_link"]["entity"]
        payment = e["payload"]["payment"]["entity"]
        if payment.get("status") != "captured":
            return None
        return {"ref": link["reference_id"], "payment_id": payment["id"], "amount_paise": int(payment["amount"])}


def from_env(env, public_url):
    import os
    kind = os.getenv("CONTROL_PAYMENTS", "mock" if env == "dev" else "razorpay")
    if kind == "mock":
        return MockPayments(public_url)
    if kind == "razorpay":
        return RazorpayPayments(os.environ["CONTROL_RAZORPAY_KEY_ID"], os.environ["CONTROL_RAZORPAY_KEY_SECRET"],
                                os.environ["CONTROL_RAZORPAY_WEBHOOK_SECRET"])
    raise RuntimeError(f"unknown CONTROL_PAYMENTS={kind}")
