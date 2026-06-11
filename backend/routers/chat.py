"""
Fixed routers/chat.py
====================
Save this as: backend/routers/chat.py

KEY FIX: This now calls run_support_agent() from agents/graph.py (the real
LangGraph pipeline) instead of the old rule-based run_agent().
Falls back to rule-based agent if LangGraph fails.
"""
from __future__ import annotations

import asyncio
import traceback
from typing import Optional
from datetime import datetime

from fastapi import APIRouter, Depends
from fastapi.responses import JSONResponse
from pydantic import BaseModel
from sqlalchemy.orm import Session

from auth.models import User
from core.database import get_db
from core.deps import get_current_user
from services.ai_agent import run_agent  # kept as fallback
from services.memory import clear_customer_memory, get_customer_memory
from tickets.models import Message, MessageRole, Ticket, TicketPriority, TicketStatus

router = APIRouter(prefix="/chat", tags=["chat"])

_sessions: dict[str, list[dict]] = {}
MAX_HISTORY = 20


class ChatMessage(BaseModel):
    message: str
    session_id: Optional[str] = None
    selected_order_id: Optional[int] = None
    attachments: list[dict] | None = None


@router.post("/message")
def send_message(
    data: ChatMessage,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Main chat endpoint.
    Routes through the LangGraph agentic pipeline (agents/graph.py).
    Falls back to rule-based agent if LangGraph fails.
    """
    session_key = data.session_id or str(current_user.id)
    chat_history = _sessions.setdefault(session_key, [])

    message = data.message or ""
    if data.attachments:
        attachment_lines = [
            f"- {item.get('original_name') or item.get('name') or 'attachment'} "
            f"({item.get('content_type') or item.get('type') or 'file'})"
            for item in data.attachments
        ]
        message = f"{message}\n\nCustomer attachments:\n" + "\n".join(attachment_lines)

    result = None

    # ── Try LangGraph agent first ─────────────────────────────────────────────
    try:
        from agents.graph import run_support_agent

        loop = asyncio.new_event_loop()
        try:
            result = loop.run_until_complete(
                run_support_agent(
                    customer_id=current_user.id,
                    customer_name=current_user.full_name or "Customer",
                    message=message,
                    chat_history=chat_history,
                    db=db,
                    selected_order_id=data.selected_order_id,
                )
            )
        finally:
            loop.close()

    except Exception as graph_exc:
        print(f"[CHAT] LangGraph agent failed: {graph_exc}")
        traceback.print_exc()

        # ── Fallback to rule-based agent ──────────────────────────────────────
        try:
            result = run_agent(
                message=message,
                customer_id=current_user.id,
                customer_name=current_user.full_name,
                chat_history=chat_history,
                db=db,
            )
        except Exception as fallback_exc:
            print(f"[CHAT] Rule-based fallback also failed: {fallback_exc}")
            traceback.print_exc()
            return JSONResponse(
                status_code=500,
                content={
                    "error": "chat_agent_failed",
                    "detail": str(fallback_exc),
                    "response": (
                        "Something went wrong with the support system. "
                        "Please try again or contact us directly."
                    ),
                    "timestamp": datetime.utcnow().isoformat(),
                },
            )

    # ── Update session history ────────────────────────────────────────────────
    chat_history.append({"role": "user", "content": message})
    chat_history.append({"role": "assistant", "content": result["response"]})
    if len(chat_history) > MAX_HISTORY:
        _sessions[session_key] = chat_history[-MAX_HISTORY:]

    # ── Create ticket on escalation ───────────────────────────────────────────
    ticket_id = None
    if result.get("needs_handoff") or result.get("escalated"):
        try:
            ticket = Ticket(
                user_id=current_user.id,
                title=(data.message or "Escalated chat request")[:80],
                status=TicketStatus.pending_agent,
                priority=TicketPriority.high,
                sentiment_score=result.get("sentiment_score"),
                urgency_score=result.get("urgency_score"),
                detected_language=result.get("language", "en"),
                summary=(
                    "Automatically escalated from AI chat due to "
                    "negative sentiment, urgency, or human request."
                ),
                category="AI Chat Escalation",
                channel_metadata={
                    "source": "ai_chat",
                    "session_id": session_key,
                    "attachments": data.attachments or [],
                    "intent": result.get("intent"),
                },
            )
            db.add(ticket)
            db.flush()
            db.add(Message(
                ticket_id=ticket.id,
                user_id=current_user.id,
                role=MessageRole.user,
                content=message,
            ))
            db.add(Message(
                ticket_id=ticket.id,
                role=MessageRole.bot,
                content=result["response"],
                sources=result.get("sources"),
            ))
            db.commit()
            ticket_id = ticket.id
        except Exception as ticket_exc:
            print(f"[CHAT] Ticket creation failed: {ticket_exc}")

    # ── Return response ───────────────────────────────────────────────────────
    sentiment_info = result.get("sentiment", {})
    return {
        "response": result["response"],
        "sentiment": sentiment_info.get("label", "neutral"),
        "sentiment_score": result.get("sentiment_score"),
        "escalated": result.get("escalated", result.get("needs_handoff", False)),
        "memory_used": result.get("memory_used", False),
        "kb_used": result.get("kb_used", False),
        "tool_used": result.get("tool_used", False),
        "tools_used": result.get("tools_used", []),
        "intent": result.get("intent"),
        "confidence": result.get("confidence", 0.0),
        "sources": result.get("sources", []),
        "language": result.get("language", "en"),
        "escalation_reason": result.get("escalation_reason"),
        "ticket_id": ticket_id,
        "timestamp": datetime.utcnow().isoformat(),
        # Debug info (remove in production)
        "_agent": "langgraph" if "used_tools" in result else "rule_based",
    }


@router.get("/history")
def get_chat_history(
    session_id: Optional[str] = None,
    current_user: User = Depends(get_current_user),
):
    return _sessions.get(session_id or str(current_user.id), [])


@router.delete("/history")
def clear_chat_history(
    session_id: Optional[str] = None,
    current_user: User = Depends(get_current_user),
):
    _sessions[session_id or str(current_user.id)] = []
    return {"message": "Chat history cleared"}


@router.get("/memory")
def read_memory(current_user: User = Depends(get_current_user)):
    memories = get_customer_memory(current_user.id)
    return {"memories": memories, "count": len(memories)}


@router.delete("/memory")
def clear_memory(current_user: User = Depends(get_current_user)):
    clear_customer_memory(current_user.id)
    return {"message": "Customer AI memory cleared"}