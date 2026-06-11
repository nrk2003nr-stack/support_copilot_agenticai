from fastapi import APIRouter, Depends
from sqlalchemy import func
from sqlalchemy.orm import Session

from core.database import get_db
from core.security import require_role
from tickets import models as ticket_models

analytics_router = APIRouter(prefix="/analytics", tags=["analytics"])


def _enum_value(value):
    return getattr(value, "value", value)


def _overview_payload(db: Session) -> dict:
    tickets = db.query(ticket_models.Ticket).all()

    total_tickets = len(tickets)
    open_tickets = sum(1 for t in tickets if _enum_value(t.status) == "open")
    resolved_tickets = sum(1 for t in tickets if _enum_value(t.status) == "resolved")
    pending_agent = sum(1 for t in tickets if _enum_value(t.status) == "pending_agent")
    sla_breaches = sum(1 for t in tickets if bool(t.sla_breached))

    sentiment_values = [t.sentiment_score for t in tickets if t.sentiment_score is not None]
    csat_values = [t.csat_score for t in tickets if t.csat_score is not None]

    first_response_minutes = []
    resolution_hours = []
    reopened_tickets = 0

    for t in tickets:
        if t.first_response_at and t.created_at:
            first_response_minutes.append((t.first_response_at - t.created_at).total_seconds() / 60.0)
        if t.resolved_at and t.created_at:
            resolution_hours.append((t.resolved_at - t.created_at).total_seconds() / 3600.0)
        if _enum_value(t.status) == "open" and t.resolved_at is not None:
            reopened_tickets += 1

    agent_rows = (
        db.query(ticket_models.Ticket.agent_id, func.count(ticket_models.Ticket.id))
        .filter(ticket_models.Ticket.agent_id.isnot(None))
        .group_by(ticket_models.Ticket.agent_id)
        .all()
    )

    resolution_rate = round((resolved_tickets / total_tickets * 100) if total_tickets else 0.0, 1)

    return {
        "total_tickets": total_tickets,
        "open_tickets": open_tickets,
        "resolved_tickets": resolved_tickets,
        "resolution_rate": resolution_rate,
        "live_resolution_rate": resolution_rate,
        "escalation_rate": round((pending_agent / total_tickets * 100) if total_tickets else 0.0, 1),
        "reopen_rate": round((reopened_tickets / total_tickets * 100) if total_tickets else 0.0, 1),
        "avg_sentiment_score": round(sum(sentiment_values) / len(sentiment_values), 3) if sentiment_values else 0.0,
        "avg_csat_rating": round(sum(csat_values) / len(csat_values), 2) if csat_values else 0.0,
        "avg_first_response_minutes": round(sum(first_response_minutes) / len(first_response_minutes), 1) if first_response_minutes else None,
        "avg_resolution_hours": round(sum(resolution_hours) / len(resolution_hours), 1) if resolution_hours else None,
        "sla_breaches": sla_breaches,
        "agent_load": [
            {"agent_id": agent_id, "open_tickets": count}
            for agent_id, count in agent_rows
        ],
    }


@analytics_router.get("/overview")
def overview(db: Session = Depends(get_db), _=Depends(require_role("admin", "agent"))):
    return _overview_payload(db)


@analytics_router.get("/dashboard")
def dashboard(db: Session = Depends(get_db), _=Depends(require_role("admin", "agent"))):
    return _overview_payload(db)


@analytics_router.get("/tickets/by-status")
def tickets_by_status(db: Session = Depends(get_db), _=Depends(require_role("admin", "agent"))):
    rows = (
        db.query(ticket_models.Ticket.status, func.count(ticket_models.Ticket.id))
        .group_by(ticket_models.Ticket.status)
        .all()
    )
    return [{"name": _enum_value(status), "value": count} for status, count in rows]


@analytics_router.get("/tickets/by-priority")
def tickets_by_priority(db: Session = Depends(get_db), _=Depends(require_role("admin", "agent"))):
    rows = (
        db.query(ticket_models.Ticket.priority, func.count(ticket_models.Ticket.id))
        .group_by(ticket_models.Ticket.priority)
        .all()
    )
    return [{"name": _enum_value(priority), "value": count} for priority, count in rows]


@analytics_router.get("/channels/mix")
def channel_mix(db: Session = Depends(get_db), _=Depends(require_role("admin", "agent"))):
    rows = (
        db.query(ticket_models.Ticket.channel, func.count(ticket_models.Ticket.id))
        .group_by(ticket_models.Ticket.channel)
        .all()
    )
    return [{"name": _enum_value(channel), "value": count} for channel, count in rows]
