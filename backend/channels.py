import hashlib
import hmac
from typing import Optional

from fastapi import APIRouter, Depends, Header, HTTPException, Request
from pydantic import BaseModel
from sqlalchemy.orm import Session

from core.config import settings
from core.database import get_db
from core.security import require_role
from auth.models import User
from tickets.models import Channel, ChannelMessage, Ticket, TicketPriority, TicketStatus

channels_router = APIRouter(prefix="/channels", tags=["channels"])


class OutboundMessage(BaseModel):
    to: str
    body: str
    ticket_id: Optional[int] = None


def _enabled(provider: str) -> bool:
    return bool(getattr(settings, f"{provider.upper()}_ENABLED", False))


def _verify_hmac(secret: str, body: bytes, signature: Optional[str]) -> bool:
    if not secret:
        return True
    if not signature:
        return False
    digest = hmac.new(secret.encode(), body, hashlib.sha256).hexdigest()
    return hmac.compare_digest(signature, digest)


def normalize_message(provider: str, payload: dict) -> dict:
    if provider == "slack":
        event = payload.get("event", payload)
        return {"external_id": event.get("ts"), "from": event.get("user"), "body": event.get("text", ""), "channel": "slack"}
    if provider in {"whatsapp", "twilio"}:
        return {"external_id": payload.get("MessageSid"), "from": payload.get("From"), "body": payload.get("Body", ""), "channel": "whatsapp"}
    if provider == "email":
        return {"external_id": payload.get("message_id"), "from": payload.get("from"), "body": payload.get("text", ""), "channel": "email"}
    return {"external_id": payload.get("id"), "from": payload.get("from"), "body": payload.get("body", ""), "channel": provider}


@channels_router.get("/status")
def channel_status(_=Depends(require_role("agent", "admin"))):
    providers = ["web", "email", "whatsapp", "slack"]
    return {
        provider: {
            "enabled": provider == "web" or _enabled(provider),
            "mode": "real" if _enabled(provider) else "mock",
        }
        for provider in providers
    }


@channels_router.post("/{provider}/webhook")
async def inbound_webhook(
    provider: str,
    request: Request,
    x_signature: Optional[str] = Header(None),
    x_slack_signature: Optional[str] = Header(None),
    db: Session = Depends(get_db),
):
    if provider not in {"email", "whatsapp", "twilio", "slack"}:
        raise HTTPException(status_code=404, detail="Unsupported channel")

    body = await request.body()
    secret = getattr(settings, f"{provider.upper()}_WEBHOOK_SECRET", "") or ""
    if not _verify_hmac(secret, body, x_signature or x_slack_signature):
        raise HTTPException(status_code=401, detail="Invalid webhook signature")

    try:
        payload = await request.json()
    except Exception:
        payload = dict(await request.form())

    normalized = normalize_message(provider, payload)
    channel_value = "whatsapp" if provider == "twilio" else normalized["channel"]
    ticket = None
    owner = db.query(User).order_by(User.id.asc()).first()
    if owner:
        ticket = Ticket(
            user_id=owner.id,
            title=f"{provider.title()} message from {normalized.get('from') or 'unknown'}",
            status=TicketStatus.open,
            priority=TicketPriority.medium,
            channel=Channel(channel_value) if channel_value in Channel._value2member_map_ else Channel.web,
            channel_message_id=normalized.get("external_id"),
            channel_metadata={"from": normalized.get("from"), "raw": payload},
        )
        db.add(ticket)
        db.flush()
    db.add(ChannelMessage(
        provider=provider,
        external_id=normalized.get("external_id"),
        direction="inbound",
        ticket_id=ticket.id if ticket else None,
        payload={"raw": payload, "normalized": normalized},
        status="received",
    ))
    db.commit()
    return {"ok": True, "mode": "real" if _enabled(provider) else "mock", "message": normalized, "ticket_id": ticket.id if ticket else None}


@channels_router.post("/{provider}/send")
def send_message(
    provider: str,
    req: OutboundMessage,
    db: Session = Depends(get_db),
    _=Depends(require_role("agent", "admin")),
):
    status = "sent" if _enabled(provider) else "mock_sent"
    row = ChannelMessage(
        provider=provider,
        direction="outbound",
        ticket_id=req.ticket_id,
        payload=req.model_dump(),
        status=status,
    )
    db.add(row)
    db.commit()
    return {"ok": True, "status": status, "mode": "real" if _enabled(provider) else "mock"}
